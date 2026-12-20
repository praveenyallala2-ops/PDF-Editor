const request = require('supertest');
const app = require('../src/server');
const { PDFDocument } = require('pdf-lib');

describe('PDF Studio server', () => {
  test('health endpoint responds', async () => {
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });

  test('unknown API route returns 404', async () => {
    const response = await request(app).get('/api/unknown');
    expect(response.status).toBe(404);
  });

  test('rejects an invalid PDF upload', async () => {
    const response = await request(app)
      .post('/api/pdf/upload')
      .attach('pdf', Buffer.from('not a pdf'), { filename: 'invalid.pdf', contentType: 'application/pdf' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('The uploaded file is not a valid PDF.');
  });

  test('accepts and reports a valid PDF upload', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 200]);
    const bytes = await pdf.save();
    const response = await request(app)
      .post('/api/pdf/upload')
      .attach('pdf', Buffer.from(bytes), { filename: 'valid.pdf', contentType: 'application/pdf' });
    expect(response.status).toBe(201);
    expect(response.body.file.pages).toBe(1);
  });
});
