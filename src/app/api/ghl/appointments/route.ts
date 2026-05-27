import { NextRequest, NextResponse } from 'next/server';

/**
 * API Route for GHL Appointment Mutations (v2.0)
 * Handles POST (Create) and PUT (Update)
 * 
 * Create: POST /calendars/events/appointments
 * Update: PUT /calendars/events/appointments/{eventId}
 */

export async function POST(request: NextRequest) {
  try {
    const apiKey = request.headers.get('x-ghl-api-key');
    if (!apiKey) {
      return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
    }

    const body = await request.json();
    const url = 'https://services.leadconnectorhq.com/calendars/events/appointments';
    
    // Ensure override flags are set for new appointments
    const payload = {
      ...body,
      ignoreFreeBusy: true,
      ignoreDateRange: true
    };
    
    const apiResponse = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await apiResponse.json();

    if (!apiResponse.ok) {
      console.error("GHL Create Appointment Error:", JSON.stringify({ payload, response: data }, null, 2));
      return NextResponse.json({ 
        message: data.message || `GHL API Error: ${apiResponse.status}`,
        details: data
      }, { status: apiResponse.status });
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error: any) {
    console.error("GHL Create API Route Exception:", error);
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const apiKey = request.headers.get('x-ghl-api-key');
    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('eventId');
    
    if (!apiKey) {
      return NextResponse.json({ message: 'API key is missing' }, { status: 401 });
    }
    
    if (!eventId) {
      return NextResponse.json({ message: 'Event ID is missing' }, { status: 400 });
    }
    
    const body = await request.json();
    
    // Some GHL accounts require ignoreFreeBusy as a query parameter to truly override conflicts
    const url = new URL(`https://services.leadconnectorhq.com/calendars/events/appointments/${eventId}`);
    url.searchParams.append('ignoreFreeBusy', 'true');
    url.searchParams.append('ignoreDateRange', 'true');

    // Create a payload that is compatible with GHL's expectations for PUT
    // We include all fields from body but ensure the override flags are set
    // Note: We remove contactId as GHL does not allow changing contactId via PUT update
    const { contactId, ...rest } = body;
    const payload: any = {
        ...rest,
        ignoreFreeBusy: true,
        ignoreDateRange: true
    };

    // Ensure assignedUserId is handled correctly
    if (payload.assignedUserId === 'unassigned' || !payload.assignedUserId) {
        delete payload.assignedUserId;
    }

    const apiResponse = await fetch(url.toString(), {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (apiResponse.ok) {
      const responseBody = await apiResponse.text();
      if (responseBody) {
        return NextResponse.json(JSON.parse(responseBody), { status: 200 });
      }
      return NextResponse.json({ message: 'Update successful in GHL' }, { status: 200 });
    } else {
      let errorData;
      const errorBody = await apiResponse.text();
      try {
        errorData = JSON.parse(errorBody);
      } catch (e) {
        errorData = { message: errorBody || `GHL API Error: ${apiResponse.status} ${apiResponse.statusText}` };
      }

      console.error("GHL Update Appointment Error:", JSON.stringify({ eventId, payload, response: errorData }, null, 2));
      
      // If still failing with "no longer available", it might be that GHL requires the update to be a POST with special fields for some calendar types
      // but standard V2 is PUT.
      
      return NextResponse.json({ 
        message: errorData.message || `GHL API Error: ${apiResponse.status}`,
        details: errorData
      }, { status: apiResponse.status });
    }
  } catch (error: any) {
    console.error("GHL Update API Route Exception:", error);
    return NextResponse.json({ message: 'Internal Server Error', error: error.message }, { status: 500 });
  }
}
