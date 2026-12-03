const path = require('path');
const dotenv = require('dotenv');
const { validateEnv } = require('../src/config/env');

dotenv.config({
  path: path.resolve(__dirname, '../.env.test'),
  override: true,
});

const parsedUrl = new URL(process.env.DATABASE_URL);
const dbName = parsedUrl.pathname.replace('/', '');

if (dbName !== 'retail_crm_test') {
  throw new Error(
    `Refusing to run automated tests against "${dbName}". Tests must exclusively target retail_crm_test.`
  );
}

validateEnv(process.env);
