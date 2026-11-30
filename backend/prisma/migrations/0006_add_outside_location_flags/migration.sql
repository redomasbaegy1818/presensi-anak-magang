ALTER TABLE "Attendance"
ADD COLUMN "checkInOutsideLocation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "checkOutOutsideLocation" BOOLEAN NOT NULL DEFAULT false;
