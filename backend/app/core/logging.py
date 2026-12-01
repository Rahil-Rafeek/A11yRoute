"""Structured logging setup for A11yRoute."""

import logging
import sys


def setup_logging(level: str = "INFO") -> logging.Logger:
    """Configure root logger with consistent formatting and return app logger."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(
        level=numeric_level,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        handlers=[logging.StreamHandler(sys.stdout)],
        force=True,
    )
    return logging.getLogger("a11yroute")

