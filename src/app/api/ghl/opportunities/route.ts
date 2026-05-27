import { NextRequest, NextResponse } from 'next/server';

/**
 * API Route for GHL Opportunities (v2.0)
 * Handles GET (Search), POST (Create), PUT (Update), and DELETE (Delete)
 */

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v1';
  const locationId = request.headers.get('x-ghl-location-id');

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
  }
  
  if (apiVersion === 'v2' && !locationId) {
    return NextResponse.json({ message: 'Location ID is required for API v2' }, { status: 400 });
  }

  const headers: HeadersInit = {
    'Authorization': `Bearer ${apiKey}`,
    'Accept': 'application/json',
  };
  if (apiVersion === 'v2') {
    headers['Version'] = '2021-07-28';
  }

  // === FETCH PIPELINES ===
  if (searchParams.get('endpoint') === 'pipelines') {
    let pipelineUrl: URL;
    if (apiVersion === 'v2') {
      pipelineUrl = new URL('https://services.leadconnectorhq.com/opportunities/pipelines');
      pipelineUrl.searchParams.set('locationId', locationId!);
    } else { // v1
      pipelineUrl = new URL('https://rest.gohighlevel.com/v1/pipelines/');
    }

    try {
      const apiResponse = await fetch(pipelineUrl.toString(), { headers });
      const data = await apiResponse.json();

      if (!apiResponse.ok) {
          return NextResponse.json({ message: data.message || `Failed to fetch pipelines (status: ${apiResponse.status})`, error: data.error || data }, { status: apiResponse.status });
      }
      return NextResponse.json({ pipelines: data.pipelines }, { status: 200 });

    } catch (error: any) {
      return NextResponse.json({ message: 'Internal Server Error fetching pipelines', error: error.message }, { status: 500 });
    }
  }

  // === FETCH OPPORTUNITIES ===
  const pipelineId = searchParams.get('pipelineId');

  if (!pipelineId && apiVersion === 'v1') {
    // For v1, pipelineId is required. Return empty to avoid errors.
    return NextResponse.json({ opportunities: [] }, { status: 200 });
  }
  
  let ghlApiUrl: URL;
  
  if (apiVersion === 'v2') {
    ghlApiUrl = new URL('https://services.leadconnectorhq.com/opportunities/search');
    ghlApiUrl.searchParams.set('location_id', locationId!);
    if (pipelineId) {
      ghlApiUrl.searchParams.set('pipeline_id', pipelineId);
    }
    
    // Forward other supported v2 search params from the client
    searchParams.forEach((value, key) => {
        if (!['pipelineId', 'endpoint', 'pipeline_id', 'location_id'].includes(key)) {
          ghlApiUrl.searchParams.append(key, value);
        }
    });

  } else { // v1
    ghlApiUrl = new URL(`https://rest.gohighlevel.com/v1/pipelines/${pipelineId!}/opportunities`);
    searchParams.forEach((value, key) => {
      if (key !== 'pipelineId' && key !== 'endpoint') {
        ghlApiUrl.searchParams.append(key, value);
      }
    });
  }

  try {
    const apiResponse = await fetch(ghlApiUrl.toString(), { headers });
    
    if (!apiResponse.ok) {
      const errorData = await apiResponse.json().catch(() => ({ message: `GHL API Error: ${apiResponse.statusText}` }));
      return NextResponse.json({ message: errorData.message || `An error occurred with GHL API (status: ${apiResponse.status})`, error: errorData.error || errorData.message }, { status: apiResponse.status });
    }
    
    const data = await apiResponse.json();
    return NextResponse.json(data, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error fetching opportunities', error: error.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const body = await request.json();

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
  }

  const url = 'https://services.leadconnectorhq.com/opportunities/';
  
  // CRITICAL: GHL V2 Opportunity Creation (POST) strict schema requirements.
  // metadata/UI fields like 'tags' MUST be removed.
  const { tags, ...cleanBody } = body;
  
  try {
    const apiResponse = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(cleanBody),
    });

    const data = await apiResponse.json();

    if (!apiResponse.ok) {
      console.error("GHL Create Opportunity Error:", JSON.stringify({ payload: cleanBody, response: data }, null, 2));
      return NextResponse.json({ 
        message: data.message || `GHL API Error: ${apiResponse.status}`,
        details: data
      }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const body = await request.json();

  if (!apiKey || !id) {
    return NextResponse.json({ message: 'API key or Opportunity ID is missing' }, { status: 401 });
  }

  const url = `https://services.leadconnectorhq.com/opportunities/${id}`;
  
  // CRITICAL: GHL V2 Opportunity Update (PUT) has extremely strict schema requirements.
  // 1. Immutable fields like 'contactId' MUST be removed.
  // 2. Metadata/UI fields like 'tags' MUST be removed.
  // 3. 'locationId' MUST NOT exist in the PUT body for opportunities, even though it's required for POST.
  // Inclusion of any of these will result in a 400 "property should not exist" error.
  const { contactId, tags, locationId, ...cleanBody } = body;

  try {
    const apiResponse = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(cleanBody),
    });

    const data = await apiResponse.json();

    if (!apiResponse.ok) {
      console.error("GHL Update Opportunity Error:", JSON.stringify({ id, payload: cleanBody, response: data }, null, 2));
      return NextResponse.json({ 
        message: data.message || `GHL API Error: ${apiResponse.status}`,
        details: data
      }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('opportunityId');

  if (!apiKey || !id) {
    return NextResponse.json({ message: 'API key or Opportunity ID is missing' }, { status: 401 });
  }

  const url = `https://services.leadconnectorhq.com/opportunities/${id}`;

  try {
    const apiResponse = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Accept': 'application/json',
      },
    });

    const text = await apiResponse.text();
    let data;
    try {
        data = text ? JSON.parse(text) : {};
    } catch (e) {
        data = { message: text };
    }

    if (!apiResponse.ok) {
      console.error("GHL Delete Opportunity Error:", JSON.stringify({ id, response: data }, null, 2));
      return NextResponse.json({ 
        message: data.message || `GHL API Error: ${apiResponse.status}`,
        details: data
      }, { status: apiResponse.status });
    }

    return NextResponse.json({ success: true, ...data }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}
