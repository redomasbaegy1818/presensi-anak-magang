-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN "checkInLatitude" DOUBLE PRECISION;
ALTER TABLE "Attendance" ADD COLUMN "checkInLongitude" DOUBLE PRECISION;
ALTER TABLE "Attendance" ADD COLUMN "checkInDistanceMeters" INTEGER;
ALTER TABLE "Attendance" ADD COLUMN "checkOutLatitude" DOUBLE PRECISION;
ALTER TABLE "Attendance" ADD COLUMN "checkOutLongitude" DOUBLE PRECISION;
ALTER TABLE "Attendance" ADD COLUMN "checkOutDistanceMeters" INTEGER;

-- AlterTable
ALTER TABLE "AttendanceSetting" ADD COLUMN "requireLocation" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AttendanceSetting" ADD COLUMN "officeLatitude" DOUBLE PRECISION;
ALTER TABLE "AttendanceSetting" ADD COLUMN "officeLongitude" DOUBLE PRECISION;
ALTER TABLE "AttendanceSetting" ADD COLUMN "officeRadiusMeters" INTEGER NOT NULL DEFAULT 150;
