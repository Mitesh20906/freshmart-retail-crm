require('dotenv').config();

const { validateEnv } = require('./config/env');
const app = require('./app');

const env = validateEnv();

app.listen(env.port, () => {
  console.log(`Retail CRM Backend listening on http://localhost:${env.port}`);
});
