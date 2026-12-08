"""Pydantic schemas package."""

from app.schemas.academic_activity import (
    AcademicActivityCreate,
    AcademicActivityResponse,
    AcademicActivityUpdate,
)
from app.schemas.auth import (
    AuthenticatedUserResponse,
    FacultyRegisterRequest,
    FacultyRegisterResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LoginResponse,
    ResetPasswordRequest,
)
from app.schemas.dashboard import (
    ActivityTypeStat,
    CategoryStat,
    DashboardSummaryResponse,
    YearStat,
)
from app.schemas.document import DocumentResponse
from app.schemas.faculty import (
    FacultyCreate,
    FacultyDetailResponse,
    FacultyResponse,
    FacultySelfUpdate,
    FacultyUpdate,
)
from app.schemas.fdp_record import FDPRecordCreate, FDPRecordResponse, FDPRecordUpdate
from app.schemas.report import GeneratedReportResponse
from app.schemas.user import UserCreate, UserResponse, UserStatusUpdate, UserUpdate

__all__ = [
    "AcademicActivityCreate",
    "AcademicActivityResponse",
    "AcademicActivityUpdate",
    "ActivityTypeStat",
    "AuthenticatedUserResponse",
    "CategoryStat",
    "DashboardSummaryResponse",
    "DocumentResponse",
    "FacultyCreate",
    "FacultyDetailResponse",
    "FacultyRegisterRequest",
    "FacultyRegisterResponse",
    "FacultyResponse",
    "FacultySelfUpdate",
    "FacultyUpdate",
    "FDPRecordCreate",
    "FDPRecordResponse",
    "FDPRecordUpdate",
    "ForgotPasswordRequest",
    "ForgotPasswordResponse",
    "GeneratedReportResponse",
    "LoginRequest",
    "LoginResponse",
    "ResetPasswordRequest",
    "UserCreate",
    "UserResponse",
    "UserStatusUpdate",
    "UserUpdate",
    "YearStat",
]
