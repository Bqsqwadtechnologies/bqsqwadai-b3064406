import sys

with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# Count opening and closing divs in the return block
return_start = -1
for i, line in enumerate(lines):
    if 'return (' in line and i > 500: # heuristic to find the main return
        return_start = i
        break

if return_start != -1:
    content = "".join(lines[return_start:])
    open_divs = content.count('<div')
    close_divs = content.count('</div>')
    
    print(f"Return starts at line {return_start + 1}")
    print(f"Open divs: {open_divs}, Close divs: {close_divs}")
    
    # We need to ensure that from 'return (' onwards, there are matching tags.
    # The return looks like:
    # return (
    #   <div (parent)
    #     {theme.wallpaper && <div />} (not counted if self-closing)
    #     {theme.overlay > 0 && <div />} (not counted if self-closing)
    #     <div (z-10)
    #       ...
    #       {dragging && <div (dragging)></div>}
    #       ...
    #       <div (Explore AI tiles wrapper?) - Wait, let's look at the structure.
    
    # Let's just fix the end. 
    # The return block starts at 565.
    # 566: <div (root)
    # 596: <div (z-10)
    # There are two main containers opened.
    
    # Looking at the end of the file:
    # 1243: />
    # 1244: </div> (closes z-10?)
    # 1245: </div> (closes root?)
    # 1246: );
    # 1247: }
    
    # If the typecheck says 566 has no closing tag, and we have two </div> at the end, 
    # it means there's an extra <div> opened somewhere inside that isn't closed, 
    # OR we are missing one </div> at the very end.
    
    # Let's count properly.
else:
    print("Return not found")
