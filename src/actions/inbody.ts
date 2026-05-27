'use server';

const INBODY_BASE_URL = 'https://apiind.lookinbody.com';

const getHeaders = (apiKey: string, account: string) => ({
  'Content-Type': 'application/json',
  'Account': account,
  'API-KEY': apiKey,
});

/**
 * Helper to get value from object regardless of key case and trim whitespace
 */
function getValue(obj: any, targetKey: string) {
  if (!obj) return undefined;
  const lowerTarget = targetKey.toLowerCase().trim();
  for (const k in obj) {
    if (k.toLowerCase().trim() === lowerTarget) return obj[k];
  }
  // Try fallback for common InBody nested structures if any
  if (obj.InBody && typeof obj.InBody === 'object') {
    return getValue(obj.InBody, targetKey);
  }
  return undefined;
}

export async function getServerPublicIP() {
  try {
    const response = await fetch('https://api.ipify.org?format=json', { cache: 'no-store' });
    const data = await response.json();
    return { success: true, ip: data.ip };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function testInBodyConnection(apiKey: string, account: string) {
  try {
    const response = await fetch(`${INBODY_BASE_URL}/user/test`, {
      method: 'POST',
      headers: getHeaders(apiKey, account),
      cache: 'no-store'
    });
    if (response.status === 200) {
      return { success: true, message: "Connected Successfully (200 OK)" };
    }
    const errorBody = await response.text();
    return { success: false, message: `Status ${response.status}: ${errorBody || 'Check API Key/Account'}` };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function fetchInBodyData(mobileNumber: string, apiKey: string, account: string) {
  try {
    const dtResponse = await fetch(`${INBODY_BASE_URL}/inbody/GetDateTimes`, {
      method: 'POST',
      headers: getHeaders(apiKey, account),
      body: JSON.stringify({ usertoken: mobileNumber }), 
      cache: 'no-store'
    });

    if (!dtResponse.ok) {
      const errText = await dtResponse.text();
      return { success: false, message: `Cloud Error (${dtResponse.status}): ${errText || 'Failed to fetch dates.'}` };
    }

    const dates = await dtResponse.json();
    if (!Array.isArray(dates) || dates.length === 0) {
      return { success: false, message: "No measurement history found." };
    }

    const results = [];
    const rawResults = [];
    const recentDates = dates.slice(-20);

    for (const timestamp of recentDates) {
      const dataResponse = await fetch(`${INBODY_BASE_URL}/inbody/GetInBodyData`, {
        method: 'POST',
        headers: getHeaders(apiKey, account),
        body: JSON.stringify({ usertoken: mobileNumber, datetimes: timestamp }),
        cache: 'no-store'
      });
      
      if (dataResponse.ok) {
        const item = await dataResponse.json();
        const result = Array.isArray(item) ? item[0] : item;
        if (result) {
          rawResults.push(result);
          // Prioritize WT and AGE as requested
          results.push({
            weight: parseFloat(getValue(result, 'WT') || getValue(result, 'Weight') || 0),
            skeletalMuscleMass: parseFloat(getValue(result, 'SMM') || 0),
            bodyFatMass: parseFloat(getValue(result, 'BFM') || 0),
            pbf: parseFloat(getValue(result, 'PBF') || 0),
            bmi: parseFloat(getValue(result, 'BMI') || 0),
            bmr: parseFloat(getValue(result, 'BMR') || 0),
            testDate: getValue(result, 'TestDate') || getValue(result, 'TestDate/Time') || timestamp,
            mobileNumber: getValue(result, 'MobileNumber') || mobileNumber,
            name: getValue(result, 'Name') || 'Member',
            height: parseFloat(getValue(result, 'Height') || getValue(result, 'HT') || 0),
            age: parseInt(getValue(result, 'AGE') || getValue(result, 'Age') || 0),
          });
        }
      }
    }

    return { success: true, data: results, raw: rawResults };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}

export async function fetchInBodyLast(mobileNumber: string, apiKey: string, account: string) {
  try {
    const dtResponse = await fetch(`${INBODY_BASE_URL}/inbody/GetDateTimes`, {
      method: 'POST',
      headers: getHeaders(apiKey, account),
      body: JSON.stringify({ usertoken: mobileNumber }), 
      cache: 'no-store'
    });
    if (!dtResponse.ok) {
      const errText = await dtResponse.text();
      return { success: false, message: `Cloud Error: ${errText}` };
    }
    const dates = await dtResponse.json();
    if (!Array.isArray(dates) || dates.length === 0) {
      return { success: false, message: "No history found." };
    }
    const latestTimestamp = dates[dates.length - 1];
    const dataResponse = await fetch(`${INBODY_BASE_URL}/inbody/GetFullInBodyData`, {
      method: 'POST',
      headers: getHeaders(apiKey, account),
      body: JSON.stringify({ usertoken: mobileNumber, datetimes: latestTimestamp }),
      cache: 'no-store'
    });
    if (!dataResponse.ok) {
      return { success: false, message: "Failed to fetch full data." };
    }
    const item = await dataResponse.json();
    const result = Array.isArray(item) ? item[0] : item;
    
    return {
      success: true,
      data: {
        weight: parseFloat(getValue(result, 'WT') || getValue(result, 'Weight') || 0),
        skeletalMuscleMass: parseFloat(getValue(result, 'SMM') || 0),
        bodyFatMass: parseFloat(getValue(result, 'BFM') || 0),
        pbf: parseFloat(getValue(result, 'PBF') || 0),
        bmi: parseFloat(getValue(result, 'BMI') || 0),
        bmr: parseFloat(getValue(result, 'BMR') || 0),
        testDate: getValue(result, 'TestDate') || getValue(result, 'TestDate/Time') || latestTimestamp,
        mobileNumber: getValue(result, 'MobileNumber') || mobileNumber,
        height: parseFloat(getValue(result, 'Height') || getValue(result, 'HT') || 0),
        age: parseInt(getValue(result, 'AGE') || getValue(result, 'Age') || 0),
        name: getValue(result, 'Name') || 'Member',
      },
      raw: result
    };
  } catch (error: any) {
    return { success: false, message: error.message };
  }
}