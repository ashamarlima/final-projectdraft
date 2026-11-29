const dotenv = require('dotenv');

// 1. Configure environment variables first
dotenv.config();

const mongoose = require('mongoose');
const app = require('./app');
const Subject = require('./features/subjects/models/Subject');
const LessonMaterial = require('./features/materials/models/LessonMaterial');

// 2. Check required environment variables
if (!process.env.GEMINI_API_KEY) {
  console.error(
    'GEMINI_API_KEY is missing from the .env file'
  );

  process.exit(1);
}

if (
  !process.env.Database_URL ||
  !process.env.database_password
) {
  console.error(
    'Database environment variables are missing'
  );

  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  console.error(
    'JWT_SECRET is missing from the .env file'
  );

  process.exit(1);
}

// 3. Database Connection
const DB_URL = process.env.Database_URL.replace(
  '<DB_PASSWORD>',
  process.env.database_password
);

mongoose.connect(DB_URL)
  .then(async () => {
    console.log('DB connection successful');

    //Bring the indexes in line with the models. This is what replaces the
    //old global subject-name index with the owner-scoped one, and what
    //adds the course to the lesson-position index so two libraries may
    //both hold a "PDF 1". Without it, an older database refuses a
    //teacher's "Mathematics" merely because the admin's general
    //"Mathematics" already uses that name.
    //
    //A failure here is logged rather than fatal: the server can still
    //serve, and scripts/syncSubjectIndexes.js can be run by hand.
    for (const model of [Subject, LessonMaterial]) {
      try {
        await model.syncIndexes();
      } catch (error) {
        console.error(
          `${model.modelName} index sync failed:`,
          error.message
        );
      }
    }

    // 4. Start server after database connects
    const PORT = process.env.PORT || 5000;

    app.listen(PORT, () => {
      console.log(
        `Server is running on port ${PORT}`
      );
    });
  })
  .catch((err) => {
    console.error(
      'DB connection error:',
      err
    );

    process.exit(1);
  });