with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# The file currently has 4 closing divs from 1244 to 1247.
# Let's try having 5.
new_lines = lines[:1244]
for _ in range(5):
    new_lines.append('      </div>\n')
new_lines.append('    );\n')
new_lines.append('}\n')

with open('src/components/chat/ChatWindow.tsx', 'w') as f:
    f.writelines(new_lines)
print("Updated to 5 closing divs")
