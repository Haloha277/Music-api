// api/index.js  
// Vercel serverless entry point  
// File ini akan di-bundle oleh esbuild menjadi satu function  

const app = require('../server');  

module.exports = (req, res) => {  
    // Pastikan Express app menangani request  
    return app(req, res);  
};
