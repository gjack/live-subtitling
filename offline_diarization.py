import os
import sys

from dotenv import load_dotenv
from mistralai.client import Mistral
from mistralai.client.models import File as MistralFile

load_dotenv()


def transcribe_with_diarization(audio_path: str) -> None:
    client = Mistral(api_key=os.environ["MISTRAL_API_KEY"])

    with open(audio_path, "rb") as f:
        result = client.audio.transcriptions.complete(
            model="voxtral-mini-latest",
            file=MistralFile(fileName=os.path.basename(audio_path), content=f),
            timestamp_granularities=["segment"],
            diarize=True,
        )

    print(f"Transcript: {result.text}\n")
    print("Segments with speaker labels:")
    for seg in result.segments or []:
        speaker = getattr(seg, "speaker_id", None) or "unknown"
        print(f"  [{seg.start:.1f}s – {seg.end:.1f}s] [{speaker}] {seg.text}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python offline_diarization.py <audio_file>")
        sys.exit(1)
    transcribe_with_diarization(sys.argv[1])
