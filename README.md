# Voxtral Live Subtitling

A web app demonstrating Mistral's full speech-to-text feature set: real-time microphone transcription and offline file transcription.

## Features

### Real-time subtitling
- One-click microphone capture with live rolling subtitles
- Partial text appears as you speak, finalized segments accumulate below
- Three latency presets: Fast (240ms), Balanced (480ms), Accurate (2.4s)
- Copy or download the full transcript as `.txt`

### File transcription
- Upload any audio file (MP3, WAV, etc.)
- Segment-level timestamps on all transcriptions
- Optional speaker diarization with color-coded speaker labels
- Optional word-level timestamps
- Optional context biasing for uncommon terms and proper nouns

## Setup

1. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate
   ```

2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

3. Copy `.env.example` to `.env` and add your Mistral API key:
   ```bash
   cp .env.example .env
   ```
   Then edit `.env`:
   ```
   MISTRAL_API_KEY=your-api-key-here
   ```

4. Start the server:
   ```bash
   python server.py
   ```

5. Open **http://localhost:8765** in your browser.

> **Important:** use `localhost`, not `0.0.0.0` or an IP address. Browsers only grant microphone access on secure contexts (HTTPS or localhost).

## CLI scripts

Three standalone scripts demonstrate the offline API directly:

```bash
python offline_transcribe.py audio.mp3        # segment timestamps
python offline_diarization.py audio.mp3       # speaker diarization
python offline_word_timestamps.py audio.mp3   # word-level timestamps
```

## Models

| Feature | Model |
|---|---|
| Real-time transcription | `voxtral-mini-transcribe-realtime-2602` |
| File transcription | `voxtral-mini-latest` |
