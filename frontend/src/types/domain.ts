export type UserRole = 'ADMIN' | 'PARTICIPANT';

export interface AuthParticipantSummary {
  id: string;
  fullName: string;
  nimNis: string;
  division: string;
  status: ParticipantStatus;
  faceRegistered: boolean;
}

export interface AuthUser {
  userId: string;
  email: string;
  username: string | null;
  role: UserRole;
  isActive: boolean;
  participant: AuthParticipantSummary | null;
}

export interface ParticipantRegistrationPayload {
  fullName: string;
  nimNis: string;
  universitySchool: string;
  major: string;
  division: string;
  phone: string;
  email: string;
  internshipStartDate: string;
  internshipEndDate: string;
  password: string;
}

export interface ParticipantRegisterResponse {
  authenticated: boolean;
  user: AuthUser;
  participant: ParticipantProfile;
  message: string;
}

export interface SessionSummary {
  authenticated: boolean;
  user: AuthUser | null;
}

export interface AdminOverviewResponse {
  admin: AuthUser;
  timezone: string;
  attendanceDate: string;
  rules: {
    checkInStartTime: string;
    workStartTime: string;
    lateToleranceMinutes: number;
    workEndTime: string;
    checkOutEndTime: string;
    requireLocation: boolean;
    officeLatitude: number | null;
    officeLongitude: number | null;
    officeRadiusMeters: number;
  };
  summary: {
    activeParticipants: number;
    attendedToday: number;
    presentToday: number;
    lateToday: number;
    excusedToday: number;
    notCheckedInToday: number;
    checkedOutToday: number;
    outsideLocationToday?: number;
    pendingPermissions: number;
    forgotCheckOutToday?: number;
    forgotCheckOutPreviousCount?: number;
  };
  recentAttendance: AttendanceRecordItem[];
  recentPermissions: Array<{
    id: string;
    participantId: string;
    participantName: string;
    nimNis: string;
    division: string;
    type: PermissionType;
    startDate: string;
    endDate: string;
    reason: string;
    status: PermissionStatus;
    createdAt: string;
  }>;
  checkedAt: string;
}

export interface AdminParticipantsListResponse {
  participants: ParticipantProfile[];
  total: number;
  page: number;
  limit: number;
  divisions: string[];
}

export type FaceAuditAction = 'INITIAL_ENROLL' | 'SELF_UPDATE' | 'ADMIN_RESET';

export interface FaceAuditLogItem {
  id: string;
  action: FaceAuditAction;
  reason: string | null;
  modelName: string | null;
  qualityScore: number | null;
  createdAt: string;
  actorLabel: string;
  actorRole: 'ADMIN' | 'PARTICIPANT' | null;
}

export interface AdminParticipantDetailResponse {
  participant: ParticipantProfile;
  recentAttendances: AttendanceRecordItem[];
  faceAuditLogs?: FaceAuditLogItem[];
}

export interface AdminParticipantUpdatePayload {
  fullName: string;
  nimNis: string;
  universitySchool: string;
  major: string;
  division: string;
  phone: string;
  email: string;
  internshipStartDate: string;
  internshipEndDate: string;
}

export interface AdminAttendanceListItem extends AttendanceRecordItem {
  correctionCount: number;
  hasCheckInEvidence: boolean;
  hasCheckOutEvidence: boolean;
  checkInDistanceMeters: number | null;
  checkInOutsideLocation: boolean;
  checkOutDistanceMeters: number | null;
  checkOutOutsideLocation: boolean;
  isOutsideLocation: boolean;
  notes?: string;
  permissionType?: ApprovedPermissionKind | null;
}

export interface AdminAttendanceListResponse {
  records: AdminAttendanceListItem[];
  total: number;
  page: number;
  limit: number;
  participantOptions: {
    id: string;
    fullName: string;
    nimNis: string;
  }[];
}

export interface AdminAttendanceCorrectionLog {
  id: string;
  previousStatus: AttendanceStatus | null;
  newStatus: AttendanceStatus;
  previousCheckInAt: string | null;
  newCheckInAt: string | null;
  previousCheckOutAt: string | null;
  newCheckOutAt: string | null;
  reason: string;
  createdAt: string;
  adminLabel: string;
}

export interface AdminAttendanceDetailRecord {
  id: string;
  participantId: string;
  participantName: string;
  nimNis: string;
  division: string;
  participantStatus: ParticipantStatus;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInLatitude: number | null;
  checkInLongitude: number | null;
  checkInDistanceMeters: number | null;
  checkInOutsideLocation: boolean;
  checkOutLatitude: number | null;
  checkOutLongitude: number | null;
  checkOutDistanceMeters: number | null;
  checkOutOutsideLocation: boolean;
  isOutsideLocation: boolean;
  status: AttendanceStatus;
  verificationStatus: VerificationStatus;
  isCorrected: boolean;
  notes: string | null;
  permissionType?: ApprovedPermissionKind | null;
  evidences: {
    id: string;
    type: 'CHECK_IN' | 'CHECK_OUT';
    capturedAt: string;
  }[];
  correctionLogs: AdminAttendanceCorrectionLog[];
}

export interface AdminCorrectAttendancePayload {
  status: AttendanceStatus;
  checkInTime: string | null;
  checkOutTime: string | null;
  reason: string;
}

export type ParticipantStatus = 'ACTIVE' | 'INACTIVE';

export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT';

export type ApprovedPermissionKind = 'IZIN' | 'SAKIT';

export type VerificationStatus = 'VERIFIED' | 'FAILED' | 'MANUAL_OVERRIDE';

export type AttendanceActionType = 'CHECK_IN' | 'CHECK_OUT';

export interface ParticipantProfile {
  id: string;
  fullName: string;
  nimNis: string;
  universitySchool: string;
  major: string;
  division: string;
  phone: string;
  email: string;
  internshipStartDate: string;
  internshipEndDate: string;
  status: ParticipantStatus;
  faceRegistered: boolean;
  faceRegisteredAt: string | null;
}

export interface AttendanceRecordItem {
  id: string;
  participantId: string;
  participantName: string;
  nimNis: string;
  division: string;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInDistanceMeters?: number | null;
  checkInOutsideLocation?: boolean;
  checkOutDistanceMeters?: number | null;
  checkOutOutsideLocation?: boolean;
  isOutsideLocation?: boolean;
  status: AttendanceStatus;
  verificationStatus: VerificationStatus;
  isCorrected: boolean;
  notes?: string;
  permissionType?: ApprovedPermissionKind | null;
}

export interface AttendanceSettingsData {
  checkInStartTime: string;
  workStartTime: string;
  lateToleranceMinutes: number;
  workEndTime: string;
  checkOutEndTime: string;
  saveEvidence: boolean;
  requireLocation: boolean;
  officeLatitude: number | null;
  officeLongitude: number | null;
  officeRadiusMeters: number;
}

export interface AdminAttendanceSettingsDetail extends AttendanceSettingsData {
  updatedAt: string;
  updatedByLabel: string | null;
}

export interface AdminAttendanceSettingsResponse {
  settings: AdminAttendanceSettingsDetail;
  message?: string;
}

export interface ApiHealthStatus {
  status: string;
  service: string;
  timezone: string;
  database: 'connected' | 'not_configured' | 'disconnected';
  faceService: 'connected' | 'unreachable';
  timestamp: string;
}

export type FaceDetectionStatus =
  | 'face_detected'
  | 'no_face'
  | 'multiple_faces'
  | 'low_quality';

export type FaceDetectionReason =
  | 'ok'
  | 'no_face'
  | 'multiple_faces'
  | 'low_confidence'
  | 'face_too_small'
  | 'face_too_close'
  | 'partial_face'
  | 'poor_lighting'
  | 'blurry_image';

export interface FaceBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FaceDetectionResult {
  status: FaceDetectionStatus;
  reason: FaceDetectionReason;
  faceCount: number;
  bbox: FaceBoundingBox | null;
  yawScore?: number | null;
  message: string;
}

export type LivenessPurpose = 'ATTENDANCE' | 'FACE_REGISTRATION';
export type LivenessStep = 'TURN_LEFT' | 'TURN_RIGHT' | 'TURN_ANY';

export interface LivenessChallenge {
  challengeId: string;
  steps: LivenessStep[];
  expiresAt: string;
  expiresInSeconds: number;
}

export interface FaceRegistrationResult {
  registered: boolean;
  status:
    | 'registered'
    | 'no_face'
    | 'multiple_faces'
    | 'insufficient_quality'
    | 'liveness_failed';
  reason: string;
  bbox: FaceBoundingBox | null;
  registeredAt: string | null;
  updatedAt: string | null;
  message: string;
}

export type FaceVerificationState =
  | 'verified'
  | 'not_verified'
  | 'unknown_participant'
  | 'no_face'
  | 'multiple_faces'
  | 'insufficient_quality'
  | 'liveness_failed';

export interface FaceVerificationResult {
  status: FaceVerificationState;
  reason: string;
  matched: boolean;
  bbox: FaceBoundingBox | null;
  message: string;
}

export interface TodayAttendanceRecord {
  id: string;
  participantName: string;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInDistanceMeters?: number | null;
  checkInOutsideLocation?: boolean;
  checkOutDistanceMeters?: number | null;
  checkOutOutsideLocation?: boolean;
  isOutsideLocation?: boolean;
  status: AttendanceStatus;
  isCorrected: boolean;
}

export interface TodayAttendanceSummary {
  attendanceDate: string;
  nextAction: AttendanceActionType | 'COMPLETED';
  faceRegistered: boolean;
  participantActive: boolean;
  withinInternshipPeriod: boolean;
  rules: {
    checkInStartTime: string;
    workStartTime: string;
    lateToleranceMinutes: number;
    workEndTime: string;
    checkOutEndTime: string;
    requireLocation: boolean;
    officeLatitude: number | null;
    officeLongitude: number | null;
    officeRadiusMeters: number;
  };
  todayRecord: TodayAttendanceRecord | null;
  todayPermission: {
    id: string;
    type: PermissionType;
    status: PermissionStatus;
    reason: string;
    adminNote: string | null;
    startDate: string;
    endDate: string;
  } | null;
  checkoutReminder?: {
    dueToday: boolean;
    checkOutEndTime: string;
    missedDates: string[];
  };
}

export type PermissionType = 'IZIN' | 'SAKIT';
export type PermissionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface PermissionRequestItem {
  id: string;
  participantId: string;
  participantName: string;
  nimNis: string;
  division: string;
  type: PermissionType;
  startDate: string;
  endDate: string;
  reason: string;
  status: PermissionStatus;
  adminNote: string | null;
  reviewedAt: string | null;
  reviewedByLabel: string | null;
  createdAt: string;
}

export interface CreatePermissionPayload {
  type: PermissionType;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface AdminPermissionsListResponse {
  permissions: PermissionRequestItem[];
  total: number;
  pendingCount: number;
  page: number;
  limit: number;
}

export interface AttendanceConfirmationData {
  id: string;
  participantName: string;
  attendanceType: AttendanceActionType;
  attendanceDate: string;
  recordedAt: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  distanceMeters?: number | null;
  isOutsideLocation?: boolean;
  status: AttendanceStatus;
  confirmationMessage: string;
}

export interface AttendanceMarkResponse {
  recorded: boolean;
  verificationStatus: FaceVerificationState;
  message: string;
  attendance?: AttendanceConfirmationData;
}

export type ReportType = 'daily' | 'weekly' | 'monthly' | 'participant';
export type ReportExportFormat = 'xlsx' | 'pdf';

export interface ReportGroupedRow {
  key: string;
  label: string;
  secondaryLabel: string;
  participantCount: number;
  expectedDays: number;
  presentCount: number;
  lateCount: number;
  excusedCount?: number;
  absentCount: number;
  totalAttendance: number;
  totalRecords: number;
  attendancePercentage: number;
}

export interface ReportDetailRow {
  id: string;
  participantId: string;
  participantName: string;
  nimNis: string;
  division: string;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInDistanceMeters: number | null;
  checkOutDistanceMeters: number | null;
  checkInOutsideLocation: boolean;
  checkOutOutsideLocation: boolean;
  isOutsideLocation: boolean;
  status: AttendanceStatus;
  isCorrected: boolean;
  notes?: string | null;
  permissionType?: ApprovedPermissionKind | null;
}

export interface AdminAttendanceReportResponse {
  filters: {
    reportType: ReportType;
    startDate: string;
    endDate: string;
    participantId: string;
    division: string;
    status: 'ALL' | AttendanceStatus;
  };
  summary: {
    totalRecords: number;
    totalAttendance: number;
    presentCount: number;
    lateCount: number;
    excusedCount?: number;
    absentCount: number;
    outsideLocationCount: number;
    uniqueParticipants: number;
    attendancePercentage: number;
  };
  groupedRows: ReportGroupedRow[];
  detailRows: ReportDetailRow[];
  filterOptions: {
    participants: {
      id: string;
      fullName: string;
      nimNis: string;
      division: string;
    }[];
    divisions: string[];
  };
  generatedAt: string;
}
