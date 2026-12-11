require('dotenv').config();
const app = require('./app');
const { initDb } = require('./db');

const PORT = process.env.PORT || 3000;

initDb()
  .then(() => app.listen(PORT, () => {
    console.log(`Smart Queue API running on port ${PORT}`);
    console.log(`Swagger UI: http://localhost:${PORT}/api-docs`);
  }))
  .catch((err) => {
    console.error('Failed to initialize database:', err.message);
    process.exit(1);
  });
