-- Optional year of the company's current financial year end (e.g. Dec 2026).
-- When set, fiscal reports use that year instead of rolling forward from today.
ALTER TABLE companies ADD COLUMN year_end_year integer CHECK (year_end_year BETWEEN 2000 AND 2100);
