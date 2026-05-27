
'use server';

/**
 * Fetches the public IP address of the server.
 * Used for InBody API Whitelisting.
 */
export async function getServerPublicIP() {
  try {
    const response = await fetch('https://api.ipify.org?format=json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Failed to fetch IP');
    const data = await response.json();
    return { success: true, ip: data.ip || 'Unknown' };
  } catch (error: any) {
    console.error('Error detecting server IP:', error);
    return { success: false, message: error.message };
  }
}

/**
 * Tests the connection to InBody Cloud API by attempting to fetch a small sample of users.
 */
export async function testInBodyConnection(apiKey: string, account: string) {
  try {
    // Attempt to call a lightweight endpoint to verify keys and whitelist
    const response = await fetch('https://apiind.lookinbody.com/InBody/GetUsers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Account': account,
        'API-KEY': apiKey
      },
      body: JSON.stringify({ limit: 1 }),
      cache: 'no-store'
    });

    if (response.ok) {
      return { success: true, message: "Successfully connected to InBody Cloud API." };
    } else {
      const errorText = await response.text();
      return { success: false, message: errorText || `Connection failed with status ${response.status}` };
    }
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

/**
 * Helper to format date for InBody API (YYYYMMDDHHMMSS)
 */
function formatInBodyDate(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

/**
 * Interface for InBody Data fetching
 * Requires StartTime and EndTime to avoid "Empty DateTimes" error
 */
export async function fetchInBodyData(userId: string, apiKey: string, account: string) {
  try {
    // Set a wide range from year 2000 to now to get full history
    const startTime = "20000101000000";
    const endTime = formatInBodyDate(new Date());

    const response = await fetch('https://apiind.lookinbody.com/InBody/GetFullInBodyData', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Account': account,
        'API-KEY': apiKey
      },
      body: JSON.stringify({ 
        usertoken: userId,
        StartTime: startTime,
        EndTime: endTime
      }),
      cache: 'no-store'
    });

    if (!response.ok) {
      const errorText = await response.text();
      return { success: false, message: errorText || `API Error ${response.status}` };
    }

    const data = await response.json();
    
    // InBody API might return error inside 200 response
    if (data.error || (data.message && data.message !== 'Success')) {
        return { success: false, message: data.message || data.error || "Unknown API Error" };
    }

    return { success: true, data: data.Data || [], raw: data };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}
