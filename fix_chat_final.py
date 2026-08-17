with open('src/components/chat/ChatWindow.tsx', 'r') as f:
    lines = f.readlines()

# Find the return block
return_start = -1
for i, line in enumerate(lines):
    if 'return (' in line and i > 500:
        return_start = i
        break

if return_start != -1:
    # We found 22 open divs and 19 close divs in the previous run.
    # We need 3 more </div> before the final );
    
    # Let's find line 1244
    new_lines = lines[:1244]
    new_lines.append('        </div>\n')
    new_lines.append('      </div>\n')
    new_lines.append('    </div>\n')
    new_lines.append('  );\n')
    new_lines.append('}\n')
    
    with open('src/components/chat/ChatWindow.tsx', 'w') as f:
        f.writelines(new_lines)
    print("Fixed ChatWindow.tsx with correct nesting")
