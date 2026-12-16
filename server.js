const express = require('express');
const cors = require('cors');
const axios = require('axios');
const CryptoJS = require('crypto-js');

const app = express();

// ==========================================
// CORS LONGGAR (ANTI "FAILED TO FETCH")
// ==========================================
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
    optionsSuccessStatus: 200
}));
app.options('*', cors());
app.use(express.json());

const JIOSAAVN_BASE = 'https://www.jiosaavn.com/api.php';
const DES_KEY = CryptoJS.enc.Utf8.parse('38346591');

// ==========================================
// HELPER: Dekripsi URL Media (DES-ECB)
// ==========================================
function decryptMediaUrl(encryptedUrl) {
    if (!encryptedUrl) return null;
    try {
        const decrypted = CryptoJS.DES.decrypt(
            { ciphertext: CryptoJS.enc.Base64.parse(encryptedUrl) },
            DES_KEY,
            { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
        );
        const url = decrypted.toString(CryptoJS.enc.Utf8);
        if (!url || url.length < 10) return null;
        return url
            .replace(/_96_p\.mp4$/, '_320.mp4')
            .replace(/_96\.mp4$/, '_320.mp4')
            .replace(/_160\.mp4$/, '_320.mp4');
    } catch (e) {
        return null;
    }
}

// ==========================================
// HELPER: Format Song Response (FIXED)
// ==========================================
function formatSong(song) {
    // URL terenkripsi ada di more_info.encrypted_media_url
    const moreInfo = song.more_info || {};
    const encryptedUrl = moreInfo.encrypted_media_url || song.encrypted_media_url;
    const mediaUrl = decryptMediaUrl(encryptedUrl);

    // Artist: coba berbagai field
    let artist = 'Unknown';
    if (moreInfo.artistMap?.primary_artists?.length > 0) {
        artist = moreInfo.artistMap.primary_artists.map(a => a.name).join(', ');
    } else if (song.primary_artists) {
        artist = song.primary_artists;
    } else if (song.singers) {
        artist = song.singers;
    } else if (moreInfo.singers) {
        artist = moreInfo.singers;
    }

    // Album
    const album = song.album || moreInfo.album || 'Unknown';

    // Duration (dalam detik)
    const duration = parseInt(song.duration || moreInfo.duration || 0) || 0;

    // Thumbnail: upgrade resolusi
    let thumbnail = song.image || moreInfo.image || null;
    if (thumbnail) {
        thumbnail = thumbnail.replace('50x50', '500x500').replace('150x150', '500x500');
    }

    return {
        id: song.id,
        title: (song.title || 'Unknown').replace(/&quot;/g, '"').replace(/&amp;/g, '&'),
        artist,
        album,
        duration,
        thumbnail,
        download_url: mediaUrl,
        language: song.language || moreInfo.language || 'unknown',
        year: song.year || moreInfo.year || null
    };
}

// ==========================================
// ENDPOINT: SEARCH SONGS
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
            data: { query, count: songs.length, songs }
        });
    } catch (error) {
        console.error('Search Error:', error.message);
        res.status(500).json({ success: false, error: 'Gagal mencari lagu. Coba lagi.' });
    }
});

// ==========================================
// ENDPOINT: SONG DETAIL (untuk refresh URL)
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

        res.json({ success: true, data: formatSong(songData) });
    } catch (error) {
        console.error('Song Detail Error:', error.message);
        res.status(500).json({ success: false, error: 'Gagal mengambil detail lagu' });
    }
});

// ==========================================
// ROOT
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

app.use((req, res) => {
    res.status(404).json({ success: false, error: 'Endpoint tidak ditemukan' });
});

const PORT = process.env.PORT || 3000;
if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => console.log(`Music API on http://localhost:${PORT}`));
}

module.exports = app;
