import sys
from pathlib import Path

# Allow running Streamlit from the project root.
ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from backend import app  # noqa: F401

