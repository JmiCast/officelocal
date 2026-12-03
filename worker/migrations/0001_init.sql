-- Usage: one row per day, event and detail, with a counter. No identifiers.
CREATE TABLE usage (
  day TEXT NOT NULL,          -- YYYY-MM-DD (UTC)
  event TEXT NOT NULL,        -- see src/events.js
  detail TEXT NOT NULL,       -- file format or editor; '' when none
  count INTEGER NOT NULL,
  PRIMARY KEY (day, event, detail)
);

-- The :) :| :( card shown after closing a document.
CREATE TABLE ratings (
  id INTEGER PRIMARY KEY,
  created TEXT NOT NULL,      -- YYYY-MM-DDTHH:MM (UTC)
  score INTEGER NOT NULL,     -- 1 sad, 2 neutral, 3 happy
  comment TEXT,
  browser TEXT                -- coarse: "Chrome 131 · macOS"
);

-- "Report a problem", written by the user in the editor.
CREATE TABLE reports (
  id INTEGER PRIMARY KEY,
  created TEXT NOT NULL,
  message TEXT NOT NULL,
  context TEXT,               -- JSON the user saw before sending, or NULL
  browser TEXT
);

-- Errors the app ran into, one row per day and kind of error.
CREATE TABLE errors (
  day TEXT NOT NULL,
  fingerprint TEXT NOT NULL,  -- action|format|message
  action TEXT NOT NULL,
  format TEXT NOT NULL,
  message TEXT NOT NULL,
  detail TEXT,                -- stack and app version of the first one that day
  browser TEXT,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, fingerprint)
);
