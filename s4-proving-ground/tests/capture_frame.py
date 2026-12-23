"""Capture composited viewport directly. Useful for real-time WebGL scenes that
never reach screenshot-stability heuristics. Does not pause or change the game."""
import base64
from pathlib import Path
def snapshot(page,path,quality=84):
 path=Path(path);jpg=path.suffix.lower() in ('.jpg','.jpeg');args={'format':'jpeg' if jpg else 'png','fromSurface':True,'captureBeyondViewport':False}
 if jpg:args['quality']=quality
 client=page.context.new_cdp_session(page)
 try: data=client.send('Page.captureScreenshot',args)['data'];path.write_bytes(base64.b64decode(data))
 finally:client.detach()
