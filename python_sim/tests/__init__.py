"""Test package for solar_sim; ensures python_sim is on sys.path for root-level runners."""

import sys
from pathlib import Path

_PYTHON_SIM_DIR = str(Path(__file__).resolve().parent.parent)
if _PYTHON_SIM_DIR not in sys.path:
    sys.path.insert(0, _PYTHON_SIM_DIR)
