import { NextRequest, NextResponse } from 'next/server';

/**
 * API Route for GHL Appointment Mutations (v2.0)
 * Handles specific appointment operations like Update (PUT) or Delete (DELETE)
 * 
 * Update: PUT /calendars/events/appointments/{eventId}
 */

export async function PUT(
    request: NextRequest,
    { params }: { params: { eventId: string } }
) {
  const apiKey = request.headers.get('x-ghl-api-key');
  const locationId = request.headers.get('x-ghl-location-id');
  const { eventId } = params;
  const body = await request.json();

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
  }
   if (!locationId) {
    return NextResponse.json({ message: 'Location ID is missing' }, { status: 401 });
  }

  if (!eventId) {
    return NextResponse.json({ message: 'Event ID is missing from URL' }, { status: 400 });
  }

  const url = `https://services.leadconnectorhq.com/calendars/events/appointments/${eventId}`;
  
  // Clean payload: GHL V2 PUT fails if locationId or contactId are included
  const { locationId: bodyLocationId, contactId, ...cleanBody } = body;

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
      console.error("GHL Update Appointment Error:", JSON.stringify({ eventId, payload: cleanBody, response: data }, null, 2));
      return NextResponse.json({ 
        message: data.message || `GHL API Error: ${apiResponse.status}`,
        details: data
      }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 200 });
  } catch (error: any) {
    console.error("Internal Server Error in PUT appointment:", error);
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}
