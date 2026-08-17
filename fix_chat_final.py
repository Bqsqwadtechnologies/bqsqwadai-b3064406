with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# The error is still TS1005: ')' expected at 1248 (in this version). 
# This means we have an extra </div>.

# Let's try only TWO divs total at the end.
new_lines = lines[:1244]
new_lines.append('    </div>\n')
new_lines.append('  </div>\n')
new_lines.append(');\n')
new_lines.append('}\n')

with open('src/components/chat/ChatWindow.tsx', 'w') as f:
    f.writelines(new_lines)
print("Updated to exactly 2 divs at end.")
