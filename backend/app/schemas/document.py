from datetime import datetime
from pydantic import BaseModel, ConfigDict


class DocumentResponse(BaseModel):
    """Metadata for a securely stored certificate or supporting document."""

    id: int
    faculty_id: int
    faculty_name: str | None = None
    fdp_record_id: int | None = None
    activity_id: int | None = None
    title: str
    document_type: str
    original_filename: str
    content_type: str
    file_size_bytes: int
    uploaded_at: datetime

    model_config = ConfigDict(from_attributes=True)
