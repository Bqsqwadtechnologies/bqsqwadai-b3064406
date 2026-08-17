with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# If 3 divs (lines 1244, 1245, 1246) gives error at 1247 (which is the closing paren),
# it means the parser thinks it's ALREADY closed the root tag at 1246, 
# but there's something wrong with the structure.

# Let's try 2 divs again, but double check the line numbers.
new_lines = lines[:1244]
new_lines.append('      </div>\n')
new_lines.append('    </div>\n')
new_lines.append('  );\n')
new_lines.append('}\n')

with open('src/components/chat/ChatWindow.tsx', 'w') as f:
    f.writelines(new_lines)
print("Updated to exactly 2 divs, lines 1244, 1245")
