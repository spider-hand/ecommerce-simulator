import json
import logging
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker, ValidationError


SCHEMA = Path(__file__).resolve().parents[1] / "order-created.schema.json"


def load_validator():
    schema = json.loads(SCHEMA.read_text())
    Draft202012Validator.check_schema(schema)

    return Draft202012Validator(schema, format_checker=FormatChecker())


validator = load_validator()


def valid_orders(message):
    try:
        order = json.loads(message)
    except (ValueError, RecursionError) as error:
        logging.warning("Invalid OrderCreated JSON: %s", error)
        return

    try:
        validator.validate(order)
    except ValidationError as error:
        logging.warning("Invalid OrderCreated at %s: %s", error.json_path, error.validator)
        return

    yield order
