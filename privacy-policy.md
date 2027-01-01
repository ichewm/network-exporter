# Network Exporter Privacy Policy

Last updated 2027-01-01

Network Exporter is a Chrome DevTools extension for inspecting network requests and copying selected request data as JSON or Markdown.

## Data Processed By The Extension

Capture starts when Chrome DevTools opens, even before you select the Network Exporter tab. The extension can display the following data made available by DevTools.

- Request URLs
- HTTP methods and status codes
- Request and response headers
- Request payloads
- Response bodies
- Timing, size, type, MIME type, and initiator metadata

This data may include personal or sensitive information depending on the websites or local applications you inspect.

## How Data Is Used

Network Exporter uses network request data only to provide its user-facing DevTools features:

- Displaying requests in the Network Exporter panel
- Showing details for a selected request
- Copying selected requests and selected fields to the clipboard when you click a copy button

## Data Collection And Transmission

Network Exporter does not collect, sell, transmit, or share your network request data with the developer or any third party.

The extension does not use remote servers, analytics, telemetry, advertising, or tracking. Requests are held in memory for the DevTools session. Copying an export writes it to your system clipboard. The extension does not send exports to AI services.

## Local preferences

The extension saves preferences such as filter text, field order, preserve log and layout in localStorage. These can survive browser restarts. Avoid entering secrets in the filter. Clear the filter to remove the saved search text. Captured requests, selections, recording state and the sensitive-header opt-in are not saved as preferences.

## Sensitive Headers

Sensitive headers such as `Authorization`, `Cookie`, and `Set-Cookie` are excluded from exports by default. You can opt in for the current session. The filter applies to all three export formats. The inspection view can display these headers. URLs, query parameters, bodies and unrecognized headers can still contain sensitive data. Review exports before sharing.

## Permissions

Network Exporter requests only the `clipboardWrite` permission so it can copy selected exports to your clipboard after you click a copy button.

The extension does not request host permissions, `debugger`, `webRequest`, `tabs`, cookies, storage, or background network permissions.

## Chrome Web Store Limited Use Statement

Network Exporter's use of information received from Chrome APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to provide or improve the extension's single user-facing purpose: selecting, inspecting, and copying DevTools network request data locally.

## Contact

Use the [project issue tracker](https://github.com/ichewm/network-exporter/issues). Omit private request data and credentials.
