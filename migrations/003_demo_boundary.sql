ALTER TABLE users ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
UPDATE users SET is_demo=true WHERE email IN ('director@lenog.demo','finance@lenog.demo','auditor@lenog.demo');
CREATE TABLE import_batches(id serial PRIMARY KEY,company_id int NOT NULL REFERENCES companies,module text NOT NULL,filename text NOT NULL,created_by int REFERENCES users,record_count int NOT NULL,created_at timestamptz DEFAULT now(),status text DEFAULT 'Imported');
CREATE TABLE payroll_summaries(id serial PRIMARY KEY,company_id int NOT NULL REFERENCES companies,import_batch_id int REFERENCES import_batches,category text NOT NULL CHECK(category IN ('HM','FTE','ICS')),department text NOT NULL,period text NOT NULL,amount numeric(20,2) NOT NULL CHECK(amount>0),document_id int NOT NULL REFERENCES documents);
