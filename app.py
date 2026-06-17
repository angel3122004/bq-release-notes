import os
import re
import time
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Simple in-memory cache (30 minutes)
CACHE_DURATION = 1800
feed_cache = {
    "data": None,
    "last_updated": 0
}

def parse_release_notes():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    
    response = requests.get(url, headers=headers, timeout=15)
    response.raise_for_status()
    
    # Parse the Atom feed using XML ElementTree
    root = ET.fromstring(response.content)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    for entry_el in root.findall('atom:entry', ns):
        title_el = entry_el.find('atom:title', ns)
        title_text = title_el.text if title_el is not None else ""
        
        id_el = entry_el.find('atom:id', ns)
        id_text = id_el.text if id_el is not None else ""
        
        updated_el = entry_el.find('atom:updated', ns)
        updated_text = updated_el.text if updated_el is not None else ""
        
        # Link resolution (alternate link preferred)
        link_el = entry_el.find("atom:link[@rel='alternate']", ns)
        if link_el is None:
            link_el = entry_el.find("atom:link", ns)
        link_href = link_el.attrib.get('href', '') if link_el is not None else ""
        
        content_el = entry_el.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""
        
        updates = []
        if content_html:
            soup = BeautifulSoup(content_html, 'html.parser')
            h3_tags = soup.find_all('h3')
            
            if not h3_tags:
                # Standard fallback: treat whole content as one update
                text_content = soup.get_text().strip()
                # Clean up spacing
                text_content = re.sub(r'\s+', ' ', text_content)
                updates.append({
                    "type": "General",
                    "content": str(soup),
                    "text": text_content
                })
            else:
                for h3 in h3_tags:
                    update_type = h3.get_text().strip()
                    
                    # Gather siblings until next h3
                    sibling_html = []
                    sibling_text = []
                    
                    for sibling in h3.next_siblings:
                        if sibling.name == 'h3':
                            break
                        if sibling.name:
                            sibling_html.append(str(sibling))
                            sibling_text.append(sibling.get_text())
                        elif isinstance(sibling, str) and sibling.strip():
                            sibling_html.append(sibling)
                            sibling_text.append(sibling.strip())
                            
                    content_str = "".join(sibling_html).strip()
                    text_str = " ".join([t.strip() for t in sibling_text if t.strip()]).strip()
                    text_str = re.sub(r'\s+', ' ', text_str)
                    
                    updates.append({
                        "type": update_type,
                        "content": content_str,
                        "text": text_str
                    })
        
        # Extract ID anchor
        anchor = ""
        if "#" in id_text:
            anchor = id_text.split("#")[-1]
        else:
            anchor = title_text.replace(" ", "_").replace(",", "")
            
        entries.append({
            "date": title_text,
            "id": anchor,
            "link": link_href,
            "updated": updated_text,
            "updates": updates
        })
        
    return entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    if force_refresh or not feed_cache["data"] or (now - feed_cache["last_updated"]) > CACHE_DURATION:
        try:
            data = parse_release_notes()
            feed_cache["data"] = data
            feed_cache["last_updated"] = now
        except Exception as e:
            if feed_cache["data"]:
                return jsonify({
                    "status": "warning",
                    "message": f"Failed to refresh: {str(e)}. Showing cached data.",
                    "data": feed_cache["data"],
                    "last_updated": feed_cache["last_updated"]
                })
            return jsonify({
                "status": "error",
                "message": f"Failed to fetch release notes: {str(e)}"
            }), 500
            
    return jsonify({
        "status": "success",
        "data": feed_cache["data"],
        "last_updated": feed_cache["last_updated"]
    })

if __name__ == '__main__':
    # Bind to 0.0.0.0 and port 5000 by default
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
