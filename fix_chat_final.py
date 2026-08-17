with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# Let's try 2 closing divs, which is what we thought originally.
new_lines = lines[:1244]
new_lines.append('      </div>\n')
new_lines.append('    </div>\n')
new_lines.append('  );\n')
new_lines.append('}\n')

with open('src/components/chat/ChatWindow.tsx', 'w') as f:
    f.writelines(new_lines)
print("Updated to 2 closing divs")
