import json
from pathlib import Path

import pytest


@pytest.fixture
def order():
    return json.loads((Path(__file__).resolve().parents[1] / "order-created.example.json").read_text())
