
import { NextRequest, NextResponse } from 'next/server';

/**
 * Proxy API for InBody WebAPI v2.0
 * Bypasses CORS and handles sensitive keys server-side.
 */
export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type'); // 'users' or 'full'
  const userId = searchParams.get('userId');

  try {
    const { apiKey, accountId } = await request.json();

    if (!apiKey || !accountId) {
      return NextResponse.json({ message: 'Missing credentials' }, { status: 400 });
    }

    const headers = {
      'Content-Type': 'application/json',
      'Account': accountId,
      'API-KEY': apiKey
    };

    // 1. Fetch All Users (Directory)
    if (type === 'users') {
      const response = await fetch('https://apiind.lookinbody.com/InBody/GetUsers', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
        cache: 'no-store'
      });

      if (!response.ok) {
        const errorText = await response.text();
        return NextResponse.json({ message: errorText || 'Failed to fetch users from InBody Cloud' }, { status: response.status });
      }

      const data = await response.json();
      return NextResponse.json({ users: data.Data || [] });
    }

    // 2. Fetch Detailed Data for specific user
    if (type === 'full' && userId) {
      // Step A: Get User Profile
      const userRes = await fetch('https://apiind.lookinbody.com/InBody/GetUserByID', {
        method: 'POST',
        headers,
        body: JSON.stringify({ UserID: userId }),
        cache: 'no-store'
      });

      // Step B: Get Measurement Records
      const recordsRes = await fetch('https://apiind.lookinbody.com/InBody/GetFullInBodyData', {
        method: 'POST',
        headers,
        body: JSON.stringify({ usertoken: userId }),
        cache: 'no-store'
      });

      const userData = await userRes.json();
      const recordsData = await recordsRes.json();

      return NextResponse.json({
        user: userData.Data?.[0] || userData.Data || {},
        records: recordsData.Data || []
      });
    }

    return NextResponse.json({ message: 'Invalid fetch type' }, { status: 400 });

  } catch (error: any) {
    console.error("InBody Proxy Error:", error);
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
