def require_non_empty_str(value: str, field_name: str = "Value") -> str:
    """Trim whitespace and reject blank strings."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be empty or whitespace.")
    return cleaned
