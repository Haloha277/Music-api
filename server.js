const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const JIOSAAVN_BASE = 'https://www.jiosaavn.com/api.php';

app.use(cors({ origin: '*', optionsSuccessStatus: 200 }));
app.use(express.json({ limit: '32kb' }));

const upstream = axios.create({
  baseURL: JIOSAAVN_BASE,
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36'
  }
});

function cleanText(value, fallback = 'Unknown') {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function formatSong(song = {}) {
  return {
    id: String(song.id || ''),
    title: cleanText(song.title),
    artist: cleanText(song.primary_artists || song.singers),
    album: cleanText(song.album),
    duration: Math.max(0, Number.parseInt(song.duration, 10) || 0),
    thumbnail: typeof song.image === 'string'
      ? song.image.replace(/50x50|150x150|500x500/g, '500x500')
      : null,
    language: cleanText(song.language, 'unknown'),
    year: song.year ? String(song.year) : null
  };
}

function parsePositiveInt(value, fallback, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

app.get('/', (_req, res) => {
  res.json({
    success: true,
    name: 'Music API Trove',
    provider: 'JioSaavn (unofficial metadata integration)',
    note: 'This API returns song metadata only; it does not decrypt or expose protected media/download URLs.',
    endpoints: [
      { path: '/api/search/songs?query=kesariya&limit=10&page=1', method: 'GET', description: 'Search song metadata' },
      { path: '/api/songs/:id', method: 'GET', description: 'Get song metadata by ID' },
      { path: '/health', method: 'GET', description: 'Health check' }
    ]
  });
});

app.get('/health', (_req, res) => {
  res.json({ success: true, status: 'ok', service: 'music-api-trove' });
});

app.get('/api/search/songs', async (req, res) => {
  const query = typeof req.query.query === 'string' ? req.query.query.trim() : '';
  if (!query) {
    return res.status(400).json({ success: false, error: 'Parameter query wajib diisi.' });
  }
  if (query.length > 200) {
    return res.status(400).json({ success: false, error: 'Parameter query maksimal 200 karakter.' });
  }

  const limit = parsePositiveInt(req.query.limit, 10, 20);
  const page = parsePositiveInt(req.query.page, 1, 100);

  try {
    const response = await upstream.get('', {
      params: {
        __call: 'search.getResults',
        q: query,
        _format: 'json',
        _marker: '0',
        api_version: '4',
        ctx: 'web6dot0',
        limit,
        p: page
      }
    });

    const results = Array.isArray(response.data?.results) ? response.data.results : [];
    const songs = results.map(formatSong).filter(song => song.id);

    return res.json({
      success: true,
      data: { query, page, limit, count: songs.length, songs }
    });
  } catch (error) {
    console.error('Search Error:', error.message);
    return res.status(502).json({
      success: false,
      error: 'Provider musik tidak dapat dijangkau. Coba lagi nanti.'
    });
  }
});

app.get('/api/songs/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) {
    return res.status(400).json({ success: false, error: 'ID lagu tidak valid.' });
  }

  try {
    const response = await upstream.get('', {
      params: {
        __call: 'song.getDetails',
        pids: id,
        _format: 'json',
        _marker: '0',
        api_version: '4',
        ctx: 'web6dot0'
      }
    });

    const songData = response.data?.songs?.[0];
    if (!songData) {
      return res.status(404).json({ success: false, error: 'Lagu tidak ditemukan.' });
    }

    return res.json({ success: true, data: formatSong(songData) });
  } catch (error) {
    console.error('Song Detail Error:', error.message);
    return res.status(502).json({
      success: false,
      error: 'Provider musik tidak dapat dijangkau. Coba lagi nanti.'
    });
  }
});

app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Endpoint tidak ditemukan.' });
});

if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => console.log(`Music API running at http://localhost:${PORT}`));
}

module.exports = app;
