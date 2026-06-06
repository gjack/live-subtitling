import os
import sys

from dotenv import load_dotenv
from mistralai.client import Mistral
from mistralai.client.models import File as MistralFile

load_dotenv()


def transcribe(audio_path: str) -> None:
    client = Mistral(api_key=os.environ["MISTRAL_API_KEY"])

    with open(audio_path, "rb") as f:
        result = client.audio.transcriptions.complete(
            model="voxtral-mini-latest",
            file=MistralFile(fileName=os.path.basename(audio_path), content=f),
            timestamp_granularities=["segment"],
        )

    print(f"Transcript: {result.text}\n")
    print("Segments:")
    for seg in result.segments or []:
        print(f"  [{seg.start:.1f}s – {seg.end:.1f}s] {seg.text}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python offline_transcribe.py <audio_file>")
        sys.exit(1)
    transcribe(sys.argv[1])
