const axios = require('axios');
require('dotenv').config();

const USER_TOKEN = process.env.USER_TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const WEBHOOK_URL = process.env.WEBHOOK_URL;
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL) || 5000;

const DISCORD_API = 'https://discord.com/api/v9';

let processedApplications = new Set();
let isRunning = true;

console.log(`Application monitor started`);
console.log(`Polling every ${POLL_INTERVAL}ms`);
console.log(`Webhook URL configured: ${WEBHOOK_URL ? 'Yes' : 'No'}`);

async function getPendingApplications() {
  try {
    const response = await axios.get(
      `${DISCORD_API}/guilds/${GUILD_ID}/requests?status=SUBMITTED&limit=100`,
      {
        headers: {
          'Authorization': USER_TOKEN,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      }
    );

    if (!response.data.guild_join_requests) return [];

    return response.data.guild_join_requests;
  } catch (error) {
    console.error('Error fetching pending applications:', error.response?.status, error.message);
    return [];
  }
}

async function sendAlert(application) {
  try {
    if (!WEBHOOK_URL) {
      console.error('WEBHOOK_URL not set in .env');
      return;
    }

    const user = application.user;
    const userFlags = user.public_flags ? parseFlags(user.public_flags) : [];
    const badges = userFlags.length > 0 ? userFlags.join(', ') : 'None';

    const avatarUrl = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=512`
      : `https://cdn.discordapp.com/embed/avatars/${user.discriminator % 5}.png`;

    // Get form responses
    const formResponses = application.form_responses
      ? application.form_responses
          .map((r) => `**${r.label}**: ${r.response}`)
          .join('\n')
      : 'No responses';

    const embed = {
      color: 0x8B0000,
      title: 'ay someone applied',
      thumbnail: {
        url: avatarUrl,
      },
      fields: [
        {
          name: 'Username',
          value: `${user.username}${user.discriminator !== '0' ? '#' + user.discriminator : ''}`,
          inline: true,
        },
        {
          name: 'User ID',
          value: `${user.id}`,
          inline: true,
        },
        {
          name: 'Display Name',
          value: `${user.global_name || user.username}`,
          inline: true,
        },
        {
          name: 'Avatar URL',
          value: `[Click here](https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png)`,
          inline: true,
        },
        {
          name: 'Badges',
          value: badges,
          inline: true,
        },
        {
          name: 'Responses',
          value: formResponses,
          inline: false,
        },
        {
          name: 'Applied At',
          value: new Date(application.created_at).toLocaleString(),
          inline: true,
        },
      ],
      timestamp: new Date().toISOString(),
    };

    await axios.post(WEBHOOK_URL, {
      embeds: [embed],
    });

    console.log(`Alert sent for: ${user.username}`);
  } catch (error) {
    console.error('Error sending alert via webhook:', error.message);
  }
}

function parseFlags(flags) {
  const flagMap = {
    1: 'Discord Staff',
    2: 'Discord Partner',
    4: 'HypeSquad Events',
    8: 'Bug Hunter Level 1',
    16: 'House Bravery',
    32: 'House Brilliance',
    64: 'House Balance',
    128: 'Early Supporter',
    256: 'Team User',
    512: 'Bug Hunter Level 2',
    1024: 'Verified Bot',
    2048: 'Early Verified Bot Developer',
    4096: 'Discord Moderator',
    8192: 'Bot HTTP Interactions',
    16384: 'Spammer',
    32768: 'Disable Premium',
    65536: 'Active Developer',
  };

  const result = [];
  for (const value in flagMap) {
    if ((flags & value) === parseInt(value)) result.push(flagMap[value]);
  }
  return result;
}

async function startPolling() {
  console.log('Starting application polling...');

  setInterval(async () => {
    if (!isRunning) return;

    const applications = await getPendingApplications();

    if (!applications || applications.length === 0) {
      return;
    }

    for (const app of applications) {
      const appId = app.id;

      if (processedApplications.has(appId)) {
        continue;
      }

      processedApplications.add(appId);

      // Send alert
      await sendAlert(app);

      // Clean up after 24 hours
      setTimeout(() => {
        processedApplications.delete(appId);
      }, 86400000);
    }
  }, POLL_INTERVAL);
}

startPolling();

process.on('SIGINT', () => {
  console.log('\nShutting down...');
  isRunning = false;
  process.exit(0);
});
