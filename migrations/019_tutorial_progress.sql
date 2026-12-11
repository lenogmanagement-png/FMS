-- New user tutorial: which lessons each person has finished. The tutorial
-- itself runs on dummy data in the browser; this is the only thing it saves.
CREATE TABLE IF NOT EXISTS tutorial_progress (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id text NOT NULL CHECK (lesson_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);
