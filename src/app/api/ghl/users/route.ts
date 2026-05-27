import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const apiKey = request.headers.get('x-ghl-api-key');

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is required' }, { status: 401 });
  }

  const ghlApiUrl = new URL('https://services.leadconnectorhq.com/users/');
  
  // Forward all client-side search params (like locationId)
  searchParams.forEach((value, key) => {
    ghlApiUrl.searchParams.append(key, value);
  });
  
  const headers: HeadersInit = {
      'Authorization': `Bearer ${apiKey}`,
      'Version': '2021-07-28',
      'Accept': 'application/json',
  };

  try {
    const apiResponse = await fetch(ghlApiUrl.toString(), {
      method: 'GET',
      headers: headers,
    });

    if (apiResponse.status === 204) {
      return NextResponse.json({ users: [] }, { status: 200 });
    }
    
    const data = await apiResponse.json();

    if (!apiResponse.ok) {
      return NextResponse.json({ message: data.message || `An error occurred with GHL API (status: ${apiResponse.status})`, error: data }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 200 });

  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}
