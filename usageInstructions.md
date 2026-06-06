# Usage Instructions

## Setup

```bash
cd live-subtitling
cp .env.example .env
# Edit .env and add your MISTRAL_API_KEY
pip install -r requirements.txt
```

## Run the web app

```bash
python server.py
# Open http://localhost:8765 in your browser
```

## Realtime subtitling

1. Open http://localhost:8765
2. Select a latency preset (Fast / Balanced / Accurate)
3. Click **Start** — allow microphone access when prompted
4. Speak — partial subtitles appear immediately; finalized segments appear below with timestamps
5. Click **Stop** when done
6. Use **Copy transcript** or **Download .txt** to export

## File transcription

1. Click **Choose File** and select an MP3, WAV, or other audio file
2. Optionally enable:
   - **Speaker diarization** — labels each segment with a speaker ID (color-coded)
   - **Word timestamps** — shows every word with its start time (hover to see the time)
   - **Context bias** — comma-separated terms to improve recognition (e.g. `Voxtral, Mistral, Vrhnika`)
3. Click **Transcribe** and wait for the result

## CLI scripts

Basic transcription with segment timestamps:
```bash
python offline_transcribe.py audio.mp3
```

Transcription with speaker diarization:
```bash
python offline_diarization.py audio.mp3
```

Transcription with word-level timestamps:
```bash
python offline_word_timestamps.py audio.mp3
```
