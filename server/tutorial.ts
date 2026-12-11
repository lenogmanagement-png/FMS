import { Router, type NextFunction, type Request, type Response } from "express";
import { query } from "./db";

/**
 * Server side of the LFMS tutorial (client/src/tutorial).
 *
 * While a lesson runs, the browser answers every API call itself from dummy
 * data and sets the `lfms_tutorial` cookie. Cookies ride on every request a
 * browser makes, however a screen makes it, so if any request ever slipped
 * past the browser sandbox, `tutorialWriteGuard` refuses it before a route
 * can save anything.
 *
 * Only writes are refused. Reads stay open because they cannot change a
 * record, and they are still limited by the person's real permissions. The
 * exceptions are the learner's own tutorial progress (the one thing the
 * tutorial is meant to save) and signing in or out.
 *
 * The cookie is shared by every tab, so a second tab used for real work
 * during a lesson is refused too, with a message saying why.
 */
export const TUTORIAL_COOKIE = "lfms_tutorial";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ALLOWED_WRITES = [/^\/api\/tutorial\//, /^\/api\/auth\//];

export function tutorialWriteGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.cookies?.[TUTORIAL_COOKIE] !== "1") return next();
  if (SAFE_METHODS.has(req.method)) return next();
  const path = req.originalUrl.split("?")[0];
  if (!path.startsWith("/api/")) return next();
  if (ALLOWED_WRITES.some((p) => p.test(path))) return next();
  res.status(403).json({
    error:
      "The LFMS tutorial is running in this browser, so nothing can be saved. Exit the tutorial (or close its tab) and try again.",
  });
}

// Lesson ids are the front end's (client/src/tutorial/lessons). Not checked
// against a list, so adding a lesson needs no server change, but kept to a
// plain slug.
const LESSON_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * The learner's own finished lessons, the only thing the tutorial writes.
 * Open to every signed in user, scoped to themselves: there is no way to read
 * or write anyone else's progress here. Mount below the sign in check.
 */
export function tutorialProgress() {
  const router = Router();
  router.get("/tutorial/progress", async (req: any, res) => {
    const rows = await query(
      `SELECT lesson_id AS "lessonId", completed_at AS "completedAt"
         FROM tutorial_progress WHERE user_id=$1 ORDER BY completed_at`,
      [req.user.id],
    );
    res.json(rows);
  });
  router.post("/tutorial/progress", async (req: any, res) => {
    const lessonId = typeof req.body?.lessonId === "string" ? req.body.lessonId : "";
    if (!LESSON_ID.test(lessonId)) {
      res.status(400).json({ error: "A valid lessonId is required" });
      return;
    }
    const [row] = await query(
      `INSERT INTO tutorial_progress(user_id,lesson_id) VALUES($1,$2)
       ON CONFLICT (user_id,lesson_id) DO UPDATE SET completed_at=now()
       RETURNING lesson_id AS "lessonId", completed_at AS "completedAt"`,
      [req.user.id, lessonId],
    );
    res.json(row);
  });
  return router;
}
