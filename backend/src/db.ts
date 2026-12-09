// import 'dotenv/config';
// import mysql from 'mysql2/promise';

// // One shared MySQL connection pool for the whole backend.
// // The values come from backend/.env (see the DB_ lines you need to add).
// export const db = mysql.createPool({
//   host: process.env.DB_HOST || 'localhost',
//   port: Number(process.env.DB_PORT) || 3306,
//   user: process.env.DB_USER || 'root',
//   password: process.env.DB_PASSWORD || '',
//   database: process.env.DB_NAME || 'plastic_scrap',
//   waitForConnections: true,
//   connectionLimit: 10,
// });

import 'dotenv/config';
import mysql from 'mysql2/promise';

export const db = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'plastic_scrap',
  waitForConnections: true,
  connectionLimit: 10,
  allowPublicKeyRetrieval: true,
});