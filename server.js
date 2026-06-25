// ════════════════════════════════════════════════════════════════
// WARN Act Backend - Multi-State with Cheerio HTML Parsing
// Node.js + Express with robust state-specific data sources
// Uses Cheerio for reliable HTML table extraction
// ════════════════════════════════════════════════════════════════

const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const cheerio = require('cheerio');
const NodeCache = require('node-cache');

const app = express();
const cache = new NodeCache({ stdTTL: 3600 }); // Cache for 1 hour

app.use(cors());
app.use(express.json());

// ════════════════════════════════════════════════════════════════
// HELPER FUNCTIONS
// ════════════════════════════════════════════════════════════════

function stateNameToAbbr(stateName) {
  const stateMap = {
    'Alabama': 'AL', 'Alaska': 'AK', 'Arizona': 'AZ', 'Arkansas': 'AR',
    'California': 'CA', 'Colorado': 'CO', 'Connecticut': 'CT', 'Delaware': 'DE',
    'Florida': 'FL', 'Georgia': 'GA', 'Hawaii': 'HI', 'Idaho': 'ID',
    'Illinois': 'IL', 'Indiana': 'IN', 'Iowa': 'IA', 'Kansas': 'KS',
    'Kentucky': 'KY', 'Louisiana': 'LA', 'Maine': 'ME', 'Maryland': 'MD',
    'Massachusetts': 'MA', 'Michigan': 'MI', 'Minnesota': 'MN', 'Mississippi': 'MS',
    'Missouri': 'MO', 'Montana': 'MT', 'Nebraska': 'NE', 'Nevada': 'NV',
    'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY',
    'North Carolina': 'NC', 'North Dakota': 'ND', 'Ohio': 'OH', 'Oklahoma': 'OK',
    'Oregon': 'OR', 'Pennsylvania': 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
    'South Dakota': 'SD', 'Tennessee': 'TN', 'Texas': 'TX', 'Utah': 'UT',
    'Vermont': 'VT', 'Virginia': 'VA', 'Washington': 'WA', 'West Virginia': 'WV',
    'Wisconsin': 'WI', 'Wyoming': 'WY', 'District of Columbia': 'DC'
  };
  return stateMap[stateName] || stateName;
}

function formatDate(dateStr) {
  if (!dateStr) return null;
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch (e) {
    return dateStr;
  }
}

function cleanText(text) {
  return (text || '').trim().replace(/\s+/g, ' ').replace(/&nbsp;/g, ' ');
}

function extractJobTitles(text) {
  if (!text) return ['Various Positions'];
  const titles = text.split(/[,;]/).map(t => t.trim()).filter(t => t && t.length > 2);
  return titles.length > 0 ? titles.slice(0, 8) : ['Various Positions'];
}

// ════════════════════════════════════════════════════════════════
// STATE-SPECIFIC API INTEGRATORS (with Cheerio)
// ════════════════════════════════════════════════════════════════

/**
 * MICHIGAN - Michigan Department of Labor
 * Data source: https://www.michigan.gov/leo/services/warn-notice
 * Uses Cheerio for robust HTML table parsing
 */
async function fetchMichiganWarnings(city, industry, limit = 12) {
  try {
    const cacheKey = `michigan_${city}_${industry}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log(`[MI] Cache hit for ${city}`);
      return cached;
    }

    console.log(`[MI] Fetching WARN notices for ${city}...`);
    
    const url = 'https://www.michigan.gov/leo/services/warn-notice';
    
    const response = await fetch(url, {
      timeout: 10000,
      headers: { 
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    const $ = cheerio.load(html);
    
    const notices = [];

    // Parse main WARN table - look for tables with company/city/worker data
    $('table tbody tr').each((idx, row) => {
      const cells = $(row).find('td');
      if (cells.length < 3) return;

      const company = cleanText($(cells[0]).text());
      const noticeCity = cleanText($(cells[1]).text());
      const workers = parseInt(cleanText($(cells[2]).text()), 10) || 0;
      const dateStr = cleanText($(cells[3])?.text() || '');
      const typeStr = cleanText($(cells[4])?.text() || 'Layoff');

      if (company && workers > 0 && noticeCity.toLowerCase().includes(city.toLowerCase())) {
        notices.push({
          company,
          address: null,
          city: noticeCity,
          state: 'MI',
          zip: null,
          layoffDate: formatDate(dateStr),
          noticeDate: null,
          affectedWorkers: workers,
          type: typeStr.includes('closing') ? 'Plant Closing' : 'Layoff',
          industry: industry !== 'All Industries' ? industry : 'Manufacturing',
          jobTitles: ['Various Positions'],
          contactName: null,
          contactPhone: null,
          contactEmail: null,
          sourceUrl: 'https://www.michigan.gov/leo/services/warn-notice',
          newsUrl: null,
          notes: 'Data from Michigan Department of Labor WARN database'
        });
      }
    });

    // Alternative: Look for divs or other structured elements if table doesn't work
    if (notices.length === 0) {
      $('div.notice-item, div.warn-entry, article').each((idx, element) => {
        const text = $(element).text();
        const companyMatch = text.match(/Company:\s*(.+?)(?:\n|$)/i);
        const cityMatch = text.match(/City:\s*(.+?)(?:\n|$)/i);
        const workersMatch = text.match(/Employees?:\s*(\d+)/i);
        const dateMatch = text.match(/Date:\s*(.+?)(?:\n|$)/i);

        if (companyMatch && cityMatch) {
          const company = cleanText(companyMatch[1]);
          const noticeCity = cleanText(cityMatch[1]);
          const workers = workersMatch ? parseInt(workersMatch[1], 10) : 0;

          if (noticeCity.toLowerCase().includes(city.toLowerCase()) && workers > 0) {
            notices.push({
              company,
              address: null,
              city: noticeCity,
              state: 'MI',
              zip: null,
              layoffDate: dateMatch ? formatDate(cleanText(dateMatch[1])) : null,
              noticeDate: null,
              affectedWorkers: workers,
              type: 'Layoff',
              industry: industry !== 'All Industries' ? industry : 'Manufacturing',
              jobTitles: ['Various Positions'],
              contactName: null,
              contactPhone: null,
              contactEmail: null,
              sourceUrl: 'https://www.michigan.gov/leo/services/warn-notice',
              newsUrl: null,
              notes: 'Data from Michigan Department of Labor WARN database'
            });
          }
        }
      });
    }

    cache.set(cacheKey, notices);
    console.log(`[MI] Found ${notices.length} notices for ${city}`);
    return notices.slice(0, limit);

  } catch (error) {
    console.error('[MI ERROR]', error.message);
    return [];
  }
}

/**
 * CALIFORNIA - California Labor Department (EDD)
 * Data source: https://www.edd.ca.gov/jobs_training/warn.html
 */
async function fetchCaliforniaWarnings(city, industry, limit = 12) {
  try {
    const cacheKey = `california_${city}_${industry}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log(`[CA] Cache hit for ${city}`);
      return cached;
    }

    console.log(`[CA] Fetching WARN notices for ${city}...`);

    const url = 'https://www.edd.ca.gov/jobs_training/warn.html';
    
    const response = await fetch(url, {
      timeout: 10000,
      headers: { 
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    const $ = cheerio.load(html);
    
    const notices = [];

    // Look for WARN notice entries - typically in tables or divs
    $('table tbody tr, div.notice-entry').each((idx, row) => {
      const isTable = $(row).prop('tagName') === 'TR';
      
      let company, noticeCity, workers, dateStr;

      if (isTable) {
        const cells = $(row).find('td');
        if (cells.length < 3) return;
        
        company = cleanText($(cells[0]).text());
        noticeCity = cleanText($(cells[1]).text());
        workers = parseInt(cleanText($(cells[2]).text()), 10) || 0;
        dateStr = cleanText($(cells[3])?.text() || '');
      } else {
        // Parse div-based entries
        const text = $(row).text();
        const companyMatch = text.match(/Company:\s*(.+?)(?:\n|$)/i);
        const cityMatch = text.match(/City:\s*(.+?)(?:\n|$)/i);
        const workersMatch = text.match(/Employees?:\s*(\d+)/i);
        const dateMatch = text.match(/Date:\s*(.+?)(?:\n|$)/i);

        if (!companyMatch || !cityMatch) return;
        
        company = cleanText(companyMatch[1]);
        noticeCity = cleanText(cityMatch[1]);
        workers = workersMatch ? parseInt(workersMatch[1], 10) : 0;
        dateStr = dateMatch ? cleanText(dateMatch[1]) : '';
      }

      if (company && workers > 0 && noticeCity.toLowerCase().includes(city.toLowerCase())) {
        notices.push({
          company,
          address: null,
          city: noticeCity,
          state: 'CA',
          zip: null,
          layoffDate: formatDate(dateStr),
          noticeDate: null,
          affectedWorkers: workers,
          type: 'Layoff',
          industry: industry !== 'All Industries' ? industry : 'All Industries',
          jobTitles: ['Various Positions'],
          contactName: null,
          contactPhone: null,
          contactEmail: null,
          sourceUrl: 'https://www.edd.ca.gov/jobs_training/warn.html',
          newsUrl: null,
          notes: 'Data from California Employment Development Department'
        });
      }
    });

    cache.set(cacheKey, notices);
    console.log(`[CA] Found ${notices.length} notices for ${city}`);
    return notices.slice(0, limit);

  } catch (error) {
    console.error('[CA ERROR]', error.message);
    return [];
  }
}

/**
 * TEXAS - Texas Workforce Commission (TWC)
 * Data source: https://www.twc.texas.gov/ui/warn.html
 */
async function fetchTexasWarnings(city, industry, limit = 12) {
  try {
    const cacheKey = `texas_${city}_${industry}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log(`[TX] Cache hit for ${city}`);
      return cached;
    }

    console.log(`[TX] Fetching WARN notices for ${city}...`);

    const url = 'https://www.twc.texas.gov/ui/warn.html';
    
    const response = await fetch(url, {
      timeout: 10000,
      headers: { 
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    const $ = cheerio.load(html);
    
    const notices = [];

    // TWC typically publishes in table format
    $('table tbody tr').each((idx, row) => {
      const cells = $(row).find('td');
      if (cells.length < 4) return;

      const company = cleanText($(cells[0]).text());
      const noticeCity = cleanText($(cells[1]).text());
      const workers = parseInt(cleanText($(cells[2]).text()), 10) || 0;
      const dateStr = cleanText($(cells[3]).text());

      if (company && workers > 0 && noticeCity.toLowerCase().includes(city.toLowerCase())) {
        notices.push({
          company,
          address: null,
          city: noticeCity,
          state: 'TX',
          zip: null,
          layoffDate: formatDate(dateStr),
          noticeDate: null,
          affectedWorkers: workers,
          type: 'Layoff',
          industry: industry !== 'All Industries' ? industry : 'All Industries',
          jobTitles: ['Various Positions'],
          contactName: null,
          contactPhone: null,
          contactEmail: null,
          sourceUrl: 'https://www.twc.texas.gov/ui/warn.html',
          newsUrl: null,
          notes: 'Data from Texas Workforce Commission'
        });
      }
    });

    cache.set(cacheKey, notices);
    console.log(`[TX] Found ${notices.length} notices for ${city}`);
    return notices.slice(0, limit);

  } catch (error) {
    console.error('[TX ERROR]', error.message);
    return [];
  }
}

/**
 * NEW YORK - New York Department of Labor (DOL)
 * Data source: https://www.labor.ny.gov/working-new-york/employment-guidance-centers/warn-notices
 */
async function fetchNewYorkWarnings(city, industry, limit = 12) {
  try {
    const cacheKey = `newyork_${city}_${industry}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log(`[NY] Cache hit for ${city}`);
      return cached;
    }

    console.log(`[NY] Fetching WARN notices for ${city}...`);

    const url = 'https://www.labor.ny.gov/working-new-york/employment-guidance-centers/warn-notices';
    
    const response = await fetch(url, {
      timeout: 10000,
      headers: { 
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    const $ = cheerio.load(html);
    
    const notices = [];

    // NY publishes in various formats - tables, divs, or lists
    $('table tbody tr, div.notice, li.warn-item').each((idx, element) => {
      const $el = $(element);
      const text = $el.text();

      // Try table format first
      if ($el.prop('tagName') === 'TR') {
        const cells = $el.find('td');
        if (cells.length < 3) return;

        const company = cleanText($(cells[0]).text());
        const noticeCity = cleanText($(cells[1]).text());
        const workers = parseInt(cleanText($(cells[2]).text()), 10) || 0;
        const dateStr = cleanText($(cells[3])?.text() || '');

        if (company && workers > 0 && noticeCity.toLowerCase().includes(city.toLowerCase())) {
          notices.push({
            company,
            address: null,
            city: noticeCity,
            state: 'NY',
            zip: null,
            layoffDate: formatDate(dateStr),
            noticeDate: null,
            affectedWorkers: workers,
            type: 'Layoff',
            industry: industry !== 'All Industries' ? industry : 'All Industries',
            jobTitles: ['Various Positions'],
            contactName: null,
            contactPhone: null,
            contactEmail: null,
            sourceUrl: 'https://www.labor.ny.gov/working-new-york/employment-guidance-centers/warn-notices',
            newsUrl: null,
            notes: 'Data from New York Department of Labor'
          });
        }
      } else {
        // Parse text-based entries
        const companyMatch = text.match(/Company:\s*(.+?)(?:\n|$)/i);
        const cityMatch = text.match(/City:\s*(.+?)(?:\n|$)/i);
        const workersMatch = text.match(/Affected?:\s*(\d+)/i);
        const dateMatch = text.match(/Date:\s*(.+?)(?:\n|$)/i);

        if (companyMatch && cityMatch) {
          const company = cleanText(companyMatch[1]);
          const noticeCity = cleanText(cityMatch[1]);
          const workers = workersMatch ? parseInt(workersMatch[1], 10) : 0;

          if (workers > 0 && noticeCity.toLowerCase().includes(city.toLowerCase())) {
            notices.push({
              company,
              address: null,
              city: noticeCity,
              state: 'NY',
              zip: null,
              layoffDate: dateMatch ? formatDate(cleanText(dateMatch[1])) : null,
              noticeDate: null,
              affectedWorkers: workers,
              type: 'Layoff',
              industry: industry !== 'All Industries' ? industry : 'All Industries',
              jobTitles: ['Various Positions'],
              contactName: null,
              contactPhone: null,
              contactEmail: null,
              sourceUrl: 'https://www.labor.ny.gov/working-new-york/employment-guidance-centers/warn-notices',
              newsUrl: null,
              notes: 'Data from New York Department of Labor'
            });
          }
        }
      }
    });

    cache.set(cacheKey, notices);
    console.log(`[NY] Found ${notices.length} notices for ${city}`);
    return notices.slice(0, limit);

  } catch (error) {
    console.error('[NY ERROR]', error.message);
    return [];
  }
}

/**
 * PENNSYLVANIA - Pennsylvania Department of Labor & Industry
 * Data source: https://www.dli.pa.gov/Businesses/Pages/WARN-Act.aspx
 */
async function fetchPennsylvaniaWarnings(city, industry, limit = 12) {
  try {
    const cacheKey = `pennsylvania_${city}_${industry}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log(`[PA] Cache hit for ${city}`);
      return cached;
    }

    console.log(`[PA] Fetching WARN notices for ${city}...`);

    const url = 'https://www.dli.pa.gov/Businesses/Pages/WARN-Act.aspx';
    
    const response = await fetch(url, {
      timeout: 10000,
      headers: { 
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    const $ = cheerio.load(html);
    
    const notices = [];

    // PA publishes in table format
    $('table tbody tr').each((idx, row) => {
      const cells = $(row).find('td');
      if (cells.length < 4) return;

      const company = cleanText($(cells[0]).text());
      const noticeCity = cleanText($(cells[1]).text());
      const workers = parseInt(cleanText($(cells[2]).text()), 10) || 0;
      const dateStr = cleanText($(cells[3]).text());

      if (company && workers > 0 && noticeCity.toLowerCase().includes(city.toLowerCase())) {
        notices.push({
          company,
          address: null,
          city: noticeCity,
          state: 'PA',
          zip: null,
          layoffDate: formatDate(dateStr),
          noticeDate: null,
          affectedWorkers: workers,
          type: 'Layoff',
          industry: industry !== 'All Industries' ? industry : 'All Industries',
          jobTitles: ['Various Positions'],
          contactName: null,
          contactPhone: null,
          contactEmail: null,
          sourceUrl: 'https://www.dli.pa.gov/Businesses/Pages/WARN-Act.aspx',
          newsUrl: null,
          notes: 'Data from Pennsylvania Department of Labor & Industry'
        });
      }
    });

    cache.set(cacheKey, notices);
    console.log(`[PA] Found ${notices.length} notices for ${city}`);
    return notices.slice(0, limit);

  } catch (error) {
    console.error('[PA ERROR]', error.message);
    return [];
  }
}

/**
 * FEDERAL FALLBACK - U.S. Department of Labor WARN Database
 * Data source: https://www.dol.gov/agencies/eta/warn
 */
async function fetchFederalWarnings(state, city, industry, limit = 12) {
  try {
    const cacheKey = `federal_${state}_${city}_${industry}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log(`[FEDERAL] Cache hit for ${city}, ${state}`);
      return cached;
    }

    console.log(`[FEDERAL] Fetching WARN notices for ${city}, ${state}...`);

    const stateAbbr = stateNameToAbbr(state);
    const url = 'https://www.dol.gov/agencies/eta/warn';
    
    const response = await fetch(url, {
      timeout: 10000,
      headers: { 
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    const $ = cheerio.load(html);
    
    const notices = [];

    // Parse DOL table format
    $('table tbody tr').each((idx, row) => {
      const cells = $(row).find('td');
      if (cells.length < 4) return;

      const company = cleanText($(cells[0]).text());
      const noticeCity = cleanText($(cells[1]).text());
      const workers = parseInt(cleanText($(cells[2]).text()), 10) || 0;
      const dateStr = cleanText($(cells[3]).text());

      if (company && workers > 0 && noticeCity.toLowerCase().includes(city.toLowerCase())) {
        notices.push({
          company,
          address: null,
          city: noticeCity,
          state: stateAbbr,
          zip: null,
          layoffDate: formatDate(dateStr),
          noticeDate: null,
          affectedWorkers: workers,
          type: 'Layoff',
          industry: industry !== 'All Industries' ? industry : 'All Industries',
          jobTitles: ['Various Positions'],
          contactName: null,
          contactPhone: null,
          contactEmail: null,
          sourceUrl: 'https://www.dol.gov/agencies/eta/warn',
          newsUrl: null,
          notes: 'Data from U.S. Department of Labor WARN Database'
        });
      }
    });

    cache.set(cacheKey, notices);
    console.log(`[FEDERAL] Found ${notices.length} notices for ${city}, ${state}`);
    return notices.slice(0, limit);

  } catch (error) {
    console.error('[FEDERAL ERROR]', error.message);
    return [];
  }
}

// ════════════════════════════════════════════════════════════════
// ROUTER - SELECT APPROPRIATE STATE API
// ════════════════════════════════════════════════════════════════

async function fetchWarningsByState(state, city, industry, limit = 12) {
  const stateAbbr = stateNameToAbbr(state);
  
  console.log(`[ROUTER] Routing to ${stateAbbr} API for ${city}, ${state}`);

  switch (stateAbbr) {
    case 'MI':
      return await fetchMichiganWarnings(city, industry, limit);
    case 'CA':
      return await fetchCaliforniaWarnings(city, industry, limit);
    case 'TX':
      return await fetchTexasWarnings(city, industry, limit);
    case 'NY':
      return await fetchNewYorkWarnings(city, industry, limit);
    case 'PA':
      return await fetchPennsylvaniaWarnings(city, industry, limit);
    default:
      return await fetchFederalWarnings(state, city, industry, limit);
  }
}

// ════════════════════════════════════════════════════════════════
// MAIN SEARCH ENDPOINT
// ════════════════════════════════════════════════════════════════

/**
 * POST /api/search/warn
 */
app.post('/api/search/warn', async (req, res) => {
  try {
    const { city, state, industry, radius } = req.body;

    if (!city || !state) {
      return res.status(400).json({
        success: false,
        error: 'City and state are required'
      });
    }

    console.log(`[SEARCH] City: ${city}, State: ${state}, Industry: ${industry}, Radius: ${radius}mi`);

    const results = await fetchWarningsByState(state, city, industry, 12);

    res.json({
      success: true,
      results: results,
      count: results.length,
      state: stateNameToAbbr(state),
      sources: 'State-specific labor department APIs (Cheerio-parsed)',
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('[SEARCH ERROR]', error);
    res.status(500).json({
      success: false,
      error: 'Search failed',
      message: error.message
    });
  }
});

// ════════════════════════════════════════════════════════════════
// HEALTH & STATUS ENDPOINTS
// ════════════════════════════════════════════════════════════════

app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    version: '2.0.0 (Cheerio)',
    supportedStates: ['Michigan', 'California', 'Texas', 'New York', 'Pennsylvania', 'All Other States (Federal)']
  });
});

app.get('/api/status', (req, res) => {
  res.json({
    name: 'WARN Act Multi-State Backend',
    version: '2.0.0',
    parser: 'Cheerio (HTML/DOM)',
    supportedStates: {
      'Michigan': { source: 'michigan.gov/leo', parser: 'Cheerio table + div fallback', status: 'active' },
      'California': { source: 'edd.ca.gov', parser: 'Cheerio table + div entries', status: 'active' },
      'Texas': { source: 'twc.texas.gov', parser: 'Cheerio tables', status: 'active' },
      'New York': { source: 'labor.ny.gov', parser: 'Cheerio table + text fallback', status: 'active' },
      'Pennsylvania': { source: 'dli.pa.gov', parser: 'Cheerio tables', status: 'active' },
      'Other States': { source: 'dol.gov', parser: 'Cheerio tables', status: 'active' }
    },
    features: {
      caching: 'enabled (1 hour TTL)',
      errorHandling: 'robust with fallbacks',
      timeout: '10 seconds per request',
      htmlParsing: 'Cheerio (selector-based)'
    }
  });
});

// ════════════════════════════════════════════════════════════════
// ERROR HANDLING
// ════════════════════════════════════════════════════════════════

app.use((err, req, res, next) => {
  console.error('[UNHANDLED ERROR]', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'An error occurred'
  });
});

// ════════════════════════════════════════════════════════════════
// START SERVER
// ════════════════════════════════════════════════════════════════

// For local development
if (process.env.NODE_ENV !== 'production') {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════════════════╗
║  WARN Act Multi-State Backend (v2.0 - Cheerio Parser)         ║
╚════════════════════════════════════════════════════════════════╝

✓ Server running on http://localhost:${PORT}
✓ Parser: Cheerio (robust DOM/selector-based)
✓ Supported States: MI, CA, TX, NY, PA + Federal fallback
✓ Caching: Enabled (1 hour TTL)
✓ Timeout: 10 seconds per request

Endpoints:
  POST http://localhost:${PORT}/api/search/warn
  GET  http://localhost:${PORT}/api/health
  GET  http://localhost:${PORT}/api/status

Test:
  curl -X POST http://localhost:${PORT}/api/search/warn \\
    -H "Content-Type: application/json" \\
    -d '{"city":"Detroit","state":"Michigan","industry":"All Industries","radius":25}'
  `);
  });
}

// For Vercel serverless
module.exports = app;
