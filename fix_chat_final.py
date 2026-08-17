with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# The error TS1005: ')' expected at 1247,3. 
# In the 3-div version, line 1247 is "  </div>".
# This means the parser sees TWO divs as enough.

new_lines = lines[:1244]
new_lines.append('    </div>\n')
new_lines.append('  </div>\n')
new_lines.append('  );\n')
new_lines.append('}\n')

with open('src/components/chat/ChatWindow.tsx', 'w') as f:
    f.writelines(new_lines)
print("Updated to exactly 2 divs total")
