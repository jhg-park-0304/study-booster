/** Where the local server lives and what it serves. `STUDY_PORT` and `STUDY_HOME` change the defaults. */
import { join, resolve } from "node:path";

/** This repository. */
export const APP_ROOT = resolve(import.meta.dirname, "..", "..");
/** The learner's own folder: profile, books, lessons, records. */
export const STUDY_HOME = resolve(process.env.STUDY_HOME ?? join(APP_ROOT, "..", "personal"));
/** Fixed, because a browser tells installed apps apart by their address: on another port this would be a different app. */
export const PORT = Number(process.env.STUDY_PORT ?? 4300);
export const URL = `http://localhost:${PORT}`;
