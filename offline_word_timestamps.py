import os
import sys

from dotenv import load_dotenv
from mistralai.client import Mistral
from mistralai.client.models import File as MistralFile

load_dotenv()


def transcribe_word_timestamps(audio_path: str) -> None:
    client = Mistral(api_key=os.environ["MISTRAL_API_KEY"])
    filename = os.path.basename(audio_path)

    with open(audio_path, "rb") as f:
        content = f.read()

    # Word-level: each segment in the response is a single word
    result = client.audio.transcriptions.complete(
        model="voxtral-mini-latest",
        file=MistralFile(fileName=filename, content=content),
        timestamp_granularities=["word"],
    )

    print("Word timestamps:")
    for word_seg in result.segments or []:
        print(f"  [{word_seg.start:.2f}s] {word_seg.text}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python offline_word_timestamps.py <audio_file>")
        sys.exit(1)
    transcribe_word_timestamps(sys.argv[1])
