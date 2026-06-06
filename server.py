import asyncio
import json
import os

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, Form
from fastapi import File as FastAPIFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from mistralai.client import Mistral
from mistralai.client.models import (
    AudioFormat,
    File as MistralFile,
    TranscriptionStreamTextDelta,
    TranscriptionStreamSegmentDelta,
    TranscriptionStreamDone,
)
from mistralai.extra.realtime import UnknownRealtimeEvent

load_dotenv()

app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
async def root():
    from fastapi.responses import FileResponse
    return FileResponse("static/index.html")


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()
    client = Mistral(api_key=os.environ["MISTRAL_API_KEY"])

    # First message is JSON config from browser
    config_raw = await ws.receive_text()
    config = json.loads(config_raw)
    latency_map = {"fast": 240, "balanced": 480, "accurate": 2400}
    delay_ms = latency_map.get(config.get("latency", "balanced"), 480)

    try:
        connection = await client.audio.realtime.connect(
            model="voxtral-mini-transcribe-realtime-2602",
            audio_format=AudioFormat(encoding="pcm_s16le", sample_rate=16000),
            target_streaming_delay_ms=delay_ms,
        )
    except Exception as e:
        try:
            await ws.send_text(json.dumps({"type": "error", "message": str(e)}))
            await ws.close()
        except Exception:
            pass
        return

    try:
        await ws.send_text(json.dumps({"type": "status", "status": "live"}))
    except WebSocketDisconnect:
        try:
            await connection.close()
        except Exception:
            pass
        return

    async def receive_audio():
        """Receive PCM frames from browser and forward to Voxtral."""
        try:
            while True:
                msg = await ws.receive()
                if "bytes" in msg and msg["bytes"]:
                    await connection.send_audio(msg["bytes"])
                elif "text" in msg:
                    data = json.loads(msg["text"])
                    if data.get("type") == "stop":
                        break
        except (WebSocketDisconnect, Exception):
            pass

    async def stream_events():
        """Receive transcript events from Voxtral and forward to browser."""
        got_segments = False
        try:
            async for event in connection:
                if isinstance(event, TranscriptionStreamTextDelta):
                    await ws.send_text(json.dumps({
                        "type": "text_delta",
                        "text": event.text,
                    }))
                elif isinstance(event, TranscriptionStreamSegmentDelta):
                    got_segments = True
                    await ws.send_text(json.dumps({
                        "type": "segment",
                        "text": event.text,
                        "start": event.start,
                        "end": event.end,
                    }))
                elif isinstance(event, TranscriptionStreamDone):
                    if not got_segments:
                        if event.segments:
                            for seg in event.segments:
                                await ws.send_text(json.dumps({
                                    "type": "segment",
                                    "text": seg.text,
                                    "start": seg.start,
                                    "end": seg.end,
                                }))
                        elif event.text:
                            # API returned no segment boundaries — emit full text as one block
                            await ws.send_text(json.dumps({
                                "type": "segment",
                                "text": event.text,
                                "start": None,
                                "end": None,
                            }))
                    await ws.send_text(json.dumps({
                        "type": "done",
                        "text": event.text,
                    }))
                    break
                elif isinstance(event, UnknownRealtimeEvent):
                    pass
        except Exception:
            pass

    receive_task = asyncio.ensure_future(receive_audio())
    stream_task = asyncio.ensure_future(stream_events())

    # Wait for whichever finishes first
    await asyncio.wait([receive_task, stream_task], return_when=asyncio.FIRST_COMPLETED)

    # Signal Mistral to finalize — this triggers TranscriptionStreamDone
    try:
        await connection.flush_audio()
        await connection.end_audio()
    except Exception:
        pass

    # Give stream_events up to 15s to receive the done event before cancelling
    if not stream_task.done():
        try:
            await asyncio.wait_for(stream_task, timeout=15.0)
        except Exception:
            stream_task.cancel()
            try:
                await stream_task
            except (asyncio.CancelledError, Exception):
                pass

    if not receive_task.done():
        receive_task.cancel()
        try:
            await receive_task
        except (asyncio.CancelledError, Exception):
            pass

    try:
        await connection.close()
    except Exception:
        pass

    try:
        await ws.send_text(json.dumps({"type": "status", "status": "idle"}))
    except Exception:
        pass


@app.post("/transcribe")
async def transcribe(
    file: UploadFile = FastAPIFile(...),
    diarize: bool = Form(False),
    word_timestamps: bool = Form(False),
    context_bias: str = Form(""),
):
    client = Mistral(api_key=os.environ["MISTRAL_API_KEY"])
    contents = await file.read()

    bias_list = [w.strip() for w in context_bias.split(",") if w.strip()] if context_bias else None

    common_kwargs = dict(
        model="voxtral-mini-latest",
        file=MistralFile(fileName=file.filename, content=contents),
    )
    if bias_list:
        common_kwargs["context_bias"] = bias_list

    # Segment-level transcription (always needed unless word-only)
    seg_kwargs = {**common_kwargs, "timestamp_granularities": ["segment"]}
    if diarize:
        seg_kwargs["diarize"] = True

    result = client.audio.transcriptions.complete(**seg_kwargs)

    segments = []
    for seg in (result.segments or []):
        s = {
            "text": seg.text,
            "start": seg.start,
            "end": seg.end,
        }
        if diarize and hasattr(seg, "speaker_id") and seg.speaker_id:
            s["speaker_id"] = seg.speaker_id
        segments.append(s)

    # Word-level timestamps — separate API call
    words = []
    if word_timestamps:
        word_result = client.audio.transcriptions.complete(
            **{**common_kwargs, "timestamp_granularities": ["word"]}
        )
        for seg in (word_result.segments or []):
            words.append({
                "text": seg.text,
                "start": seg.start,
                "end": seg.end,
            })

    return JSONResponse({
        "text": result.text,
        "segments": segments,
        "words": words,
    })


if __name__ == "__main__":
    uvicorn.run("server:app", host="0.0.0.0", port=8765, reload=True)
