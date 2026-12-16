package config

import (
	"bytes"
	"fmt"
	"os"

	"gopkg.in/yaml.v3"
)

// MergeMissingConfig returns target with every key that only exists in the
// template appended to it. Existing values, ordering and comments are kept, so
// an RC1 config.yaml keeps working after an upgrade while new sections such as
// server.trustedProxies become visible to operators (N-01).
//
// The returned list contains the dotted paths that were added.
func MergeMissingConfig(template, target []byte) ([]byte, []string, error) {
	tpl, err := decodeConfigDoc(template)
	if err != nil {
		return nil, nil, fmt.Errorf("解析配置模板失败: %w", err)
	}
	tgt, err := decodeConfigDoc(target)
	if err != nil {
		return nil, nil, fmt.Errorf("解析现有配置失败: %w", err)
	}
	added := make([]string, 0, 8)
	mergeMissingNodes(mappingOf(tgt), mappingOf(tpl), "", &added)
	if len(added) == 0 {
		return target, added, nil
	}
	var buf bytes.Buffer
	enc := yaml.NewEncoder(&buf)
	enc.SetIndent(2)
	if err := enc.Encode(tgt); err != nil {
		return nil, nil, err
	}
	if err := enc.Close(); err != nil {
		return nil, nil, err
	}
	return buf.Bytes(), added, nil
}

func decodeConfigDoc(raw []byte) (*yaml.Node, error) {
	var doc yaml.Node
	if len(bytes.TrimSpace(raw)) > 0 {
		if err := yaml.Unmarshal(raw, &doc); err != nil {
			return nil, err
		}
	}
	if doc.Kind != yaml.DocumentNode || len(doc.Content) == 0 {
		return &yaml.Node{Kind: yaml.DocumentNode, Content: []*yaml.Node{{Kind: yaml.MappingNode, Tag: "!!map"}}}, nil
	}
	if doc.Content[0].Kind != yaml.MappingNode {
		return nil, fmt.Errorf("配置根节点必须是映射")
	}
	return &doc, nil
}

func mappingOf(doc *yaml.Node) *yaml.Node {
	if doc.Kind == yaml.DocumentNode {
		return doc.Content[0]
	}
	return doc
}

func nodeKeyIndex(m *yaml.Node) map[string]int {
	index := make(map[string]int, len(m.Content)/2)
	for i := 0; i+1 < len(m.Content); i += 2 {
		index[m.Content[i].Value] = i
	}
	return index
}

func mergeMissingNodes(dst, src *yaml.Node, prefix string, added *[]string) {
	existing := nodeKeyIndex(dst)
	for i := 0; i+1 < len(src.Content); i += 2 {
		key, value := src.Content[i], src.Content[i+1]
		path := key.Value
		if prefix != "" {
			path = prefix + "." + key.Value
		}
		pos, ok := existing[key.Value]
		if !ok {
			// Copy the template pair including its leading comments so the new
			// section arrives documented.
			dst.Content = append(dst.Content, cloneNode(key), cloneNode(value))
			*added = append(*added, path)
			continue
		}
		dstValue := dst.Content[pos+1]
		if dstValue.Kind == yaml.MappingNode && value.Kind == yaml.MappingNode {
			mergeMissingNodes(dstValue, value, path, added)
		}
	}
}

func cloneNode(n *yaml.Node) *yaml.Node {
	if n == nil {
		return nil
	}
	clone := *n
	if len(n.Content) > 0 {
		clone.Content = make([]*yaml.Node, len(n.Content))
		for i, child := range n.Content {
			clone.Content[i] = cloneNode(child)
		}
	}
	return &clone
}

// RenderMergedConfig reads both files and returns the merged document.
func RenderMergedConfig(templatePath, targetPath string) ([]byte, []string, error) {
	tpl, err := os.ReadFile(templatePath)
	if err != nil {
		return nil, nil, fmt.Errorf("读取配置模板 %s: %w", templatePath, err)
	}
	tgt, err := os.ReadFile(targetPath)
	if err != nil {
		if os.IsNotExist(err) {
			tgt = nil
		} else {
			return nil, nil, fmt.Errorf("读取现有配置 %s: %w", targetPath, err)
		}
	}
	return MergeMissingConfig(tpl, tgt)
}
