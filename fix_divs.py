import sys

path = 'src/components/chat/ChatWindow.tsx'
with open(path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# The script reported 23 <div vs 20 </div>
# We need 3 more </div> tags.
# Let's find where the outer divs start.
# 1. Line 567: <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden" ...
# 2. Line 590: <div className="relative z-10 flex h-full flex-col">
# 3. ??

# Let's look at the end of the file again.
# We have 2 closing divs at the very end.
# 1242:       </div>
# 1243:     </div>

# If we have 23 opening divs and 20 closing divs, we need 3 more.
# One might be missing at the end, and maybe others inside.

# Let's try to add one more at the end.
lines.insert(1243, '      </div>\n')

with open(path, 'w', encoding='utf-8') as f:
    f.writelines(lines)
