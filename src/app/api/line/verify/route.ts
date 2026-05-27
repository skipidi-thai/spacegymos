import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const { token } = await request.json();

    if (!token) {
      return NextResponse.json({ error: 'Missing token' }, { status: 400 });
    }

    // Call LINE API to verify token (get bot info is a good test)
    const response = await fetch('https://api.line.me/v2/bot/info', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    const data = await response.json();

    if (response.ok) {
      return NextResponse.json({ success: true, botName: data.displayName });
    } else {
      // Return specific error message from LINE
      return NextResponse.json({ 
        success: false, 
        error: data.message || 'Invalid Channel Access Token',
        details: data
      }, { status: response.status });
    }
  } catch (error: any) {
    console.error("LINE Verification Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
