
import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const apiKey = request.headers.get('x-ghl-api-key');
  const apiVersion = request.headers.get('x-ghl-api-version') || 'v2'; // Default to v2
  const locationId = request.headers.get('x-ghl-location-id');
  const calendarId = searchParams.get('calendarId');

  if (!apiKey) {
    return NextResponse.json({ message: 'API key is required' }, { status: 401 });
  }

  // === FETCH APPOINTMENTS / EVENTS ===
  if (calendarId) {
    const startTime = searchParams.get('startTime'); // Expect milliseconds from client
    const endTime = searchParams.get('endTime');

    if (!startTime || !endTime) {
      return NextResponse.json({ message: 'startTime and endTime are required' }, { status: 400 });
    }

    let apiUrl: URL;
    const headers: HeadersInit = { 'Authorization': `Bearer ${apiKey}`, 'Accept': 'application/json' };

    if (apiVersion === 'v2') {
      if (!locationId) {
        return NextResponse.json({ message: 'Location ID is required for API v2' }, { status: 400 });
      }
      // Use the 'events' endpoint as requested by new component
      apiUrl = new URL('https://services.leadconnectorhq.com/calendars/events');
      apiUrl.searchParams.set('calendarId', calendarId);
      apiUrl.searchParams.set('locationId', locationId);
      // Use startTime and endTime with milliseconds for V2
      apiUrl.searchParams.set('startTime', startTime);
      apiUrl.searchParams.set('endTime', endTime);
      headers['Version'] = '2021-07-28';
    } else { // v1
      // v1 uses milliseconds for timestamps, but expects params named startDate/endDate
      apiUrl = new URL('https://rest.gohighlevel.com/v1/appointments/');
      apiUrl.searchParams.set('calendarId', calendarId);
      apiUrl.searchParams.set('startDate', startTime);
      apiUrl.searchParams.set('endDate', endTime);
    }
    
    try {
        const apiResponse = await fetch(apiUrl.toString(), { method: 'GET', headers });
        const data = await apiResponse.json();

        if (!apiResponse.ok) {
            return NextResponse.json({ message: data.message || `An error occurred with GHL API while fetching events/appointments (${apiResponse.status})` }, { status: apiResponse.status });
        }
        
        // v2 returns { events: [] }, v1 returns { appointments: [] }
        return NextResponse.json({ events: data.events, appointments: data.appointments }, { status: 200 });

    } catch (error: any) {
        return NextResponse.json({ message: 'Internal Server Error fetching events/appointments', error: error.message }, { status: 500 });
    }
  }

  // === FETCH CALENDARS ===
  let calendarsUrl: URL;
  const headers: HeadersInit = { 'Authorization': `Bearer ${apiKey}`, 'Accept': 'application/json' };

  if (apiVersion === 'v2') {
    if (!locationId) {
      return NextResponse.json({ message: 'Location ID is required for API v2' }, { status: 400 });
    }
    calendarsUrl = new URL('https://services.leadconnectorhq.com/calendars/');
    calendarsUrl.searchParams.set('locationId', locationId);
    headers['Version'] = '2021-07-28';
  } else { // v1
    calendarsUrl = new URL('https://rest.gohighlevel.com/v1/calendars/');
  }

  try {
    const apiResponse = await fetch(calendarsUrl.toString(), { method: 'GET', headers });

    // Handle case where GHL API returns a non-JSON error, or for v1 fallback
    if (!apiResponse.ok) {
        const errorText = await apiResponse.text();
        // For v1, a 404 might mean we need to check the other calendar endpoint
        if (apiVersion === 'v1' && apiResponse.status === 404) {
            const v1ServicesUrl = new URL('https://rest.gohighlevel.com/v1/calendars/services');
            const servicesResponse = await fetch(v1ServicesUrl.toString(), { method: 'GET', headers });
            const servicesData = await servicesResponse.json();

            if (!servicesResponse.ok) {
                return NextResponse.json({ message: servicesData.message || `Failed to fetch calendars from both primary and services endpoints (${servicesResponse.status})` }, { status: servicesResponse.status });
            }
            const calendarList = servicesData.calendars || servicesData.services || [];
            return NextResponse.json({ calendars: calendarList }, { status: 200 });
        }
        
        // For other errors, try to parse the text as JSON, otherwise return the text
        try {
            const errorJson = JSON.parse(errorText);
            return NextResponse.json({ message: errorJson.message || `Failed to fetch calendars from GHL API (${apiResponse.status})` }, { status: apiResponse.status });
        } catch (e) {
            return NextResponse.json({ message: errorText || `Failed to fetch calendars from GHL API (${apiResponse.status})` }, { status: apiResponse.status });
        }
    }

    const data = await apiResponse.json();

    // v2 returns { calendars: [] }, v1 can return { calendars: [] } or { services: [] }
    const calendarList = data.calendars || data.services || [];
    return NextResponse.json({ calendars: calendarList }, { status: 200 });

  } catch (error: any) {
    return NextResponse.json({ message: 'Internal Server Error fetching calendars', error: error.message }, { status: 500 });
  }
}
