function validateEnv(rawEnv = process.env) {
  const nodeEnv = rawEnv.NODE_ENV || 'development';
  const port = Number(rawEnv.PORT) || 5000;
  const corsOrigin = rawEnv.CORS_ORIGIN || 'http://localhost:3000';
  const databaseUrl = rawEnv.DATABASE_URL;
  const jwtSecret = rawEnv.JWT_SECRET;
  const jwtExpiresIn = rawEnv.JWT_EXPIRES_IN || '1d';

  if (!databaseUrl || databaseUrl.includes('CHANGE_ME')) {
    throw new Error('Configuration error: DATABASE_URL must be set with valid credentials.');
  }

  if (!jwtSecret || jwtSecret.includes('CHANGE_ME') || jwtSecret.trim().length < 32) {
    throw new Error(
      'Configuration error: JWT_SECRET must be configured with at least 32 characters.'
    );
  }

  if (!jwtExpiresIn || typeof jwtExpiresIn !== 'string' || !jwtExpiresIn.trim()) {
    throw new Error('Configuration error: JWT_EXPIRES_IN must be a valid expiration string.');
  }

  return {
    nodeEnv,
    port,
    corsOrigin,
    databaseUrl,
    jwtSecret,
    jwtExpiresIn: jwtExpiresIn.trim(),
  };
}

module.exports = {
  validateEnv,
};
