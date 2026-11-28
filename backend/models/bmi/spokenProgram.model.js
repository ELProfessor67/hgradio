import mongoose from "mongoose";

/*
  A spoken-word programme: sermon, Bible study, prayer, interview, etc.

  BMI (Violet's written confirmation) excludes spoken-word programming from
  Aggregate Streaming Hours. Listening minutes that fall inside one of these
  windows are counted as spoken word, not music.

  Either a single airing (startAt/endAt) or a weekly slot (recurrence), since
  most shows repeat every week at the same time.
*/
export const SPOKEN_CATEGORIES = [
  "sermon",
  "bible_study",
  "prayer",
  "interview",
  "ministry_discussion",
  "devotional",
  "teaching",
  "other",
];

const spokenProgramSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    host: { type: String, default: "", trim: true },
    category: { type: String, enum: SPOKEN_CATEGORIES, default: "other" },

    // Single airing
    startAt: { type: Date, default: null },
    endAt: { type: Date, default: null },

    // Weekly slot, times in UTC
    weekly: { type: Boolean, default: false },
    daysOfWeek: { type: [Number], default: [] }, // 0 = Sunday … 6 = Saturday
    startTimeUtc: { type: String, default: "" }, // "HH:MM"
    durationMin: { type: Number, default: 0 },
    activeFrom: { type: Date, default: null },
    activeUntil: { type: Date, default: null },

    notes: { type: String, default: "" },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true, versionKey: false }
);

spokenProgramSchema.index({ startAt: 1, endAt: 1 });

const SpokenProgram = mongoose.model("BmiSpokenProgram", spokenProgramSchema);
export default SpokenProgram;
