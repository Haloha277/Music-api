const express = require('express');
const cors = require('cors');
const axios = require('axios');
const CryptoJS = require('crypto-js');

const app = express();
app.use(cors({ origin: '*', optionsSuccessStatus: 200 }));
app.use(express.json());

// ==========================================
// KONFIGURASI JIOSAAVN
// ==========================================
const JIOSAAVN_BASE = 'https://www.jiosaavn.com/api.php';
const DES_KEY = CryptoJS.enc.Utf8.parse('38346591'); // Key publik JioSaavn

// ==========================================
// HELPER: Dekripsi URL Media (DES)
// ==========================================
function decryptMediaUrl(encryptedUrl) {
    if (!encryptedUrl) return null;
    try {
        const decrypted = CryptoJS.DES.decrypt(
            { ciphertext: CryptoJS.enc.Base64.parse(encryptedUrl) },
            DES_KEY,
            { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
        );
        return decrypted.toString(CryptoJS.enc.Utf8);
    } catch (e) {
        return null;
    }
}

// ==========================================
// HELPER: Format Song Response
// ==========================================
function formatSong(song) {
    const mediaUrl = decryptMediaUrl(song.encrypted_media_url);
    const downloadUrl = mediaUrl ? mediaUrl.replace('_96.mp4', '_320.mp4') : null;

    return {
        id: song.id,
        title: song.title?.replace(/&quot;/g, '"').replace(/&amp;/g, '&') || 'Unknown',
        artist: song.primary_artists || song.singers || 'Unknown',
        album: song.album || 'Unknown',
        duration: parseInt(song.duration) || 0,
        thumbnail: song.image?.replace('50x50', '500x500') || null,
        download_url: downloadUrl,
        encrypted_url: song.encrypted_media_url,
        language: song.language || 'unknown',
        year: song.year || null
    };
}

// ==========================================
// ENDPOINT: SEARCH SONGS
// GET /api/search/songs?query=kesariya&limit=10
// ==========================================
app.get('/api/search/songs', async (req, res) => {
    const { query, limit = 10, page = 1 } = req.query;
    if (!query) {
        return res.status(400).json({ success: false, error: 'Parameter query wajib diisi' });
    }

    try {
        const response = await axios.get(JIOSAAVN_BASE, {
            params: {
                __call: 'search.getResults',
                q: query,
                _format: 'json',
                _marker: '0',
                api_version: '4',
                ctx: 'web6dot0',
                limit: Math.min(parseInt(limit) || 10, 20),
                p: parseInt(page) || 1
            },
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            },
            timeout: 15000
        });

        const results = response.data?.results || [];
        const songs = results.map(formatSong);

        res.json({
            success: true,
            data: {
                query,
                count: songs.length,
                songs
            }
        });
    } catch (error) {
        console.error('Search Error:', error.message);
        res.status(500).json({
            success: false,
            error: 'Gagal mencari lagu. Coba lagi.'
        });
    }
});

// ==========================================
// ENDPOINT: SONG DETAIL
// GET /api/songs/:id
// ==========================================
app.get('/api/songs/:id', async (req, res) => {
    const { id } = req.params;

    try {
        const response = await axios.get(JIOSAAVN_BASE, {
            params: {
                __call: 'song.getDetails',
                pids: id,
                _format: 'json',
                _marker: '0',
                api_version: '4',
                ctx: 'web6dot0'
            },
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            },
            timeout: 15000
        });

        const songData = response.data?.songs?.[0];
        if (!songData) {
            return res.status(404).json({ success: false, error: 'Lagu tidak ditemukan' });
        }

        const song = formatSong(songData);
        res.json({ success: true, data: song });
    } catch (error) {
        console.error('Song Detail Error:', error.message);
        res.status(500).json({
            success: false,
            error: 'Gagal mengambil detail lagu'
        });
    }
});

// ==========================================
// ROOT: Info API
// ==========================================
app.get('/', (req, res) => {
    res.json({
        success: true,
        name: 'Music API Trove (JioSaavn Unofficial)',
        endpoints: [
            { path: '/api/search/songs', param: '?query=kesariya&limit=10', desc: 'Cari lagu' },
            { path: '/api/songs/:id', param: '', desc: 'Detail lagu by ID' }
        ]
    });
});

// 404
app.use((req, res) => {
    res.status(404).json({ success: false, error: 'Endpoint tidak ditemukan' });
});

// Local dev
const PORT = process.env.PORT || 3000;
if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => console.log(`Music API on http://localhost:${PORT}`));
}

module.exports = app;
