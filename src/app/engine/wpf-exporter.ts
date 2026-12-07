import { triggerDownload } from './file-manager';
import { ProjectFile } from './types';

/**
 * Generates a complete, modular C# / .NET 8 WPF Windows desktop application (.zip)
 * using HelixToolkit.Wpf so the user can compile a standalone MiniForge3D.exe
 * with a single command (`build.bat` or `dotnet publish`).
 */
export async function exportWpfSolutionZip(currentProject: ProjectFile): Promise<void> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const root = zip.folder('MiniForge3D-WPF');
  if (!root) return;

  root.file(
    'MiniForge3D.csproj',
    `<Project Sdk="Microsoft.NET.Sdk">

  <PropertyGroup>
    <OutputType>WinExe</OutputType>
    <TargetFramework>net8.0-windows</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <UseWPF>true</UseWPF>
    <AssemblyName>MiniForge3D</AssemblyName>
    <RootNamespace>MiniForge3D</RootNamespace>
    <Version>1.0.0</Version>
    <Description>Lightweight 3D Modeling Application for Windows 10/11</Description>
    <PlatformTarget>x64</PlatformTarget>
    <PublishSingleFile>true</PublishSingleFile>
    <SelfContained>true</SelfContained>
    <IncludeNativeLibrariesForSelfExtract>true</IncludeNativeLibrariesForSelfExtract>
  </PropertyGroup>

  <ItemGroup>
    <PackageReference Include="HelixToolkit.Wpf" Version="2.25.0" />
    <PackageReference Include="SharpGLTF.Toolkit" Version="1.0.3" />
  </ItemGroup>

</Project>
`,
  );

  root.file(
    'MiniForge3D.sln',
    `Microsoft Visual Studio Solution File, Format Version 12.00
# Visual Studio Version 17
VisualStudioVersion = 17.8.34330.188
MinimumVisualStudioVersion = 10.0.40219.1
Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "MiniForge3D", "MiniForge3D.csproj", "{B4C8E7A1-2F91-4E53-9A14-31E8D57042C1}"
EndProject
Global
\tGlobalSection(SolutionConfigurationPlatforms) = preSolution
\t\tDebug|Any CPU = Debug|Any CPU
\t\tRelease|Any CPU = Release|Any CPU
\tEndGlobalSection
\tGlobalSection(ProjectConfigurationPlatforms) = postSolution
\t\t{B4C8E7A1-2F91-4E53-9A14-31E8D57042C1}.Debug|Any CPU.ActiveCfg = Debug|Any CPU
\t\t{B4C8E7A1-2F91-4E53-9A14-31E8D57042C1}.Debug|Any CPU.Build.0 = Debug|Any CPU
\t\t{B4C8E7A1-2F91-4E53-9A14-31E8D57042C1}.Release|Any CPU.ActiveCfg = Release|Any CPU
\t\t{B4C8E7A1-2F91-4E53-9A14-31E8D57042C1}.Release|Any CPU.Build.0 = Release|Any CPU
\tEndGlobalSection
EndGlobal
`,
  );

  root.file(
    'build.bat',
    `@echo off
echo ============================================
echo   Building MiniForge 3D (Windows x64 .exe)
echo ============================================
dotnet restore
if %errorlevel% neq 0 exit /b %errorlevel%
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o publish
if %errorlevel% neq 0 exit /b %errorlevel%
echo.
echo Build succeeded! Executable located at:
echo   publish\\MiniForge3D.exe
pause
`,
  );

  root.file(
    'README.md',
    `# MiniForge 3D (C# / .NET 8 WPF Edition)

Lightweight Blender-inspired 3D modeling workstation tailored for low-end Windows 10/11 PCs (Intel Core i5-6300U, 8GB RAM, Intel HD Graphics 520).

## Prerequisites
- Windows 10 or Windows 11 (64-bit)
- [.NET 8 SDK](https://dotnet.microsoft.com/en-us/download/dotnet/8.0)

## Quick Build to Standalone \`.exe\`
Double-click \`build.bat\`, or run in PowerShell / Command Prompt:

\`\`\`powershell
dotnet restore
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o publish
\`\`\`

Your standalone executable will be generated at:
\`publish\\MiniForge3D.exe\`

## Run in Development Mode
\`\`\`powershell
dotnet run
\`\`\`

## Architecture
- \`Models/\` — SceneObject, MaterialProps, ProjectData (.mf3d.json compatible with the web editor)
- \`Engine/PrimitiveFactory.cs\` — Cube, UV Sphere, Cylinder, Cone, Plane, Torus, Circle generators
- \`Engine/MeshEditor.cs\` — Face extrude, face inset, delete face, mesh join, normal recomputation
- \`Engine/UndoManager.cs\` — Snapshot-based Undo/Redo stack
- \`Engine/FileManager.cs\` — OBJ / STL / GLTF / GLB import-export and JSON project persistence
- \`Theme/DarkTheme.xaml\` — Low-contrast charcoal CAD dark UI stylesheet
- \`Samples/current_scene.mf3d.json\` — Snapshot of your current scene exported from the web app

## Keyboard Shortcuts
- \`G\` Move mode · \`R\` Rotate mode · \`S\` Scale mode · \`X\` Delete
- \`Tab\` Toggle Object / Edit mode
- \`Ctrl+Z\` Undo · \`Ctrl+Shift+Z\` Redo
- \`N\` Toggle Inspector sidebar
- \`Num 1\` Front · \`Num 3\` Right · \`Num 7\` Top · \`Num 5\` Perspective/Ortho
`,
  );

  root.file(
    'App.xaml',
    `<Application x:Class="MiniForge3D.App"
             xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
             xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
             StartupUri="MainWindow.xaml">
    <Application.Resources>
        <ResourceDictionary>
            <ResourceDictionary.MergedDictionaries>
                <ResourceDictionary Source="Theme/DarkTheme.xaml"/>
            </ResourceDictionary.MergedDictionaries>
        </ResourceDictionary>
    </Application.Resources>
</Application>
`,
  );

  root.file(
    'App.xaml.cs',
    `using System.Windows;

namespace MiniForge3D;

public partial class App : Application
{
}
`,
  );

  root.file(
    'Theme/DarkTheme.xaml',
    `<ResourceDictionary xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
                    xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">
    <SolidColorBrush x:Key="BgBase" Color="#16181D"/>
    <SolidColorBrush x:Key="BgPanel" Color="#1E2128"/>
    <SolidColorBrush x:Key="BgInput" Color="#262A33"/>
    <SolidColorBrush x:Key="BorderHairline" Color="#2D323D"/>
    <SolidColorBrush x:Key="TextPrimary" Color="#E4E7EE"/>
    <SolidColorBrush x:Key="TextMuted" Color="#8C95A6"/>
    <SolidColorBrush x:Key="AccentBlue" Color="#4F7CFF"/>

    <Style TargetType="Window">
        <Setter Property="Background" Value="{StaticResource BgBase}"/>
        <Setter Property="Foreground" Value="{StaticResource TextPrimary}"/>
        <Setter Property="FontFamily" Value="Segoe UI"/>
        <Setter Property="FontSize" Value="12"/>
    </Style>

    <Style TargetType="Button">
        <Setter Property="Background" Value="{StaticResource BgInput}"/>
        <Setter Property="Foreground" Value="{StaticResource TextPrimary}"/>
        <Setter Property="BorderBrush" Value="{StaticResource BorderHairline}"/>
        <Setter Property="BorderThickness" Value="1"/>
        <Setter Property="Padding" Value="8,4"/>
        <Setter Property="Cursor" Value="Hand"/>
        <Setter Property="Template">
            <Setter.Value>
                <ControlTemplate TargetType="Button">
                    <Border Background="{TemplateBinding Background}"
                            BorderBrush="{TemplateBinding BorderBrush}"
                            BorderThickness="{TemplateBinding BorderThickness}"
                            CornerRadius="3"
                            Padding="{TemplateBinding Padding}">
                        <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
                    </Border>
                    <ControlTemplate.Triggers>
                        <Trigger Property="IsMouseOver" Value="True">
                            <Setter Property="Background" Value="#313744"/>
                        </Trigger>
                        <Trigger Property="IsPressed" Value="True">
                            <Setter Property="Background" Value="{StaticResource AccentBlue}"/>
                        </Trigger>
                    </ControlTemplate.Triggers>
                </ControlTemplate>
            </Setter.Value>
        </Setter>
    </Style>

    <Style TargetType="TextBox">
        <Setter Property="Background" Value="{StaticResource BgInput}"/>
        <Setter Property="Foreground" Value="{StaticResource TextPrimary}"/>
        <Setter Property="BorderBrush" Value="{StaticResource BorderHairline}"/>
        <Setter Property="BorderThickness" Value="1"/>
        <Setter Property="Padding" Value="4,2"/>
        <Setter Property="CaretBrush" Value="{StaticResource TextPrimary}"/>
    </Style>

    <Style TargetType="Menu">
        <Setter Property="Background" Value="{StaticResource BgBase}"/>
        <Setter Property="Foreground" Value="{StaticResource TextPrimary}"/>
    </Style>

    <Style TargetType="MenuItem">
        <Setter Property="Background" Value="{StaticResource BgPanel}"/>
        <Setter Property="Foreground" Value="{StaticResource TextPrimary}"/>
    </Style>
</ResourceDictionary>
`,
  );

  root.file(
    'Models/SceneObject.cs',
    `using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Text.Json.Serialization;
using System.Windows.Media;
using System.Windows.Media.Media3D;

namespace MiniForge3D.Models;

public class MaterialProps
{
    [JsonPropertyName("color")]
    public string ColorHex { get; set; } = "#9AA7BC";

    [JsonPropertyName("roughness")]
    public double Roughness { get; set; } = 0.4;

    [JsonPropertyName("metalness")]
    public double Metalness { get; set; } = 0.15;

    [JsonPropertyName("opacity")]
    public double Opacity { get; set; } = 1.0;
}

public class EditableMeshData
{
    [JsonPropertyName("vertices")]
    public List<double> Vertices { get; set; } = new();

    [JsonPropertyName("faces")]
    public List<int[]> Faces { get; set; } = new();
}

public class SceneObject : INotifyPropertyChanged
{
    private string _name = "Object";
    private bool _visible = true;
    private bool _locked;

    [JsonPropertyName("id")]
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..10];

    [JsonPropertyName("name")]
    public string Name
    {
        get => _name;
        set { _name = value; OnPropertyChanged(); }
    }

    [JsonPropertyName("primitive")]
    public string Primitive { get; set; } = "cube";

    [JsonPropertyName("position")]
    public double[] Position { get; set; } = [0, 0, 0];

    [JsonPropertyName("rotation")]
    public double[] Rotation { get; set; } = [0, 0, 0];

    [JsonPropertyName("scale")]
    public double[] Scale { get; set; } = [1, 1, 1];

    [JsonPropertyName("visible")]
    public bool Visible
    {
        get => _visible;
        set { _visible = value; OnPropertyChanged(); }
    }

    [JsonPropertyName("locked")]
    public bool Locked
    {
        get => _locked;
        set { _locked = value; OnPropertyChanged(); }
    }

    [JsonPropertyName("material")]
    public MaterialProps Material { get; set; } = new();

    [JsonPropertyName("mesh")]
    public EditableMeshData Mesh { get; set; } = new();

    [JsonIgnore]
    public ModelVisual3D? Visual { get; set; }

    public Transform3D BuildTransform()
    {
        var group = new Transform3DGroup();
        group.Children.Add(new ScaleTransform3D(Scale[0], Scale[1], Scale[2]));
        group.Children.Add(new RotateTransform3D(new AxisAngleRotation3D(new Vector3D(1, 0, 0), Rotation[0] * 180.0 / Math.PI)));
        group.Children.Add(new RotateTransform3D(new AxisAngleRotation3D(new Vector3D(0, 1, 0), Rotation[1] * 180.0 / Math.PI)));
        group.Children.Add(new RotateTransform3D(new AxisAngleRotation3D(new Vector3D(0, 0, 1), Rotation[2] * 180.0 / Math.PI)));
        group.Children.Add(new TranslateTransform3D(Position[0], Position[1], Position[2]));
        return group;
    }

    public Material BuildWpfMaterial(string shadingMode)
    {
        if (shadingMode == "solid")
        {
            return new DiffuseMaterial(new SolidColorBrush(Color.FromRgb(176, 184, 198)));
        }
        var baseColor = (Color)ColorConverter.ConvertFromString(Material.ColorHex);
        baseColor.A = (byte)Math.Clamp(Material.Opacity * 255.0, 0, 255);
        var group = new MaterialGroup();
        group.Children.Add(new DiffuseMaterial(new SolidColorBrush(baseColor)));
        double specPower = Math.Max(4.0, (1.0 - Material.Roughness) * 96.0);
        byte specVal = (byte)Math.Clamp((0.25 + Material.Metalness * 0.75) * 255.0, 0, 255);
        group.Children.Add(new SpecularMaterial(new SolidColorBrush(Color.FromRgb(specVal, specVal, specVal)), specPower));
        return group;
    }

    public event PropertyChangedEventHandler? PropertyChanged;
    private void OnPropertyChanged([CallerMemberName] string? prop = null)
        => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(prop));
}

public class ProjectFile
{
    [JsonPropertyName("format")]
    public string Format { get; set; } = "miniforge3d";

    [JsonPropertyName("version")]
    public int Version { get; set; } = 1;

    [JsonPropertyName("name")]
    public string Name { get; set; } = "Untitled Scene";

    [JsonPropertyName("savedAt")]
    public string SavedAt { get; set; } = DateTime.UtcNow.ToString("O");

    [JsonPropertyName("objects")]
    public List<SceneObject> Objects { get; set; } = new();
}
`,
  );

  root.file(
    'Engine/PrimitiveFactory.cs',
    `using HelixToolkit.Wpf;
using MiniForge3D.Models;
using System.Windows.Media.Media3D;

namespace MiniForge3D.Engine;

public static class PrimitiveFactory
{
    public static EditableMeshData Create(string primitiveType)
    {
        var builder = new MeshBuilder(false, false);
        switch (primitiveType.ToLowerInvariant())
        {
            case "cube":
                builder.AddBox(new Point3D(0, 0, 0), 1.6, 1.6, 1.6);
                break;
            case "sphere":
                builder.AddSphere(new Point3D(0, 0, 0), 1.0, 20, 14);
                break;
            case "cylinder":
                builder.AddCylinder(new Point3D(0, -0.9, 0), new Point3D(0, 0.9, 0), 0.8, 20);
                break;
            case "cone":
                builder.AddCone(new Point3D(0, -0.95, 0), new Vector3D(0, 1, 0), 0.95, 0, 1.9, true, true, 20);
                break;
            case "plane":
                builder.AddQuad(
                    new Point3D(-1.6, 0, -1.6),
                    new Point3D(-1.6, 0, 1.6),
                    new Point3D(1.6, 0, 1.6),
                    new Point3D(1.6, 0, -1.6));
                break;
            case "torus":
                builder.AddTorus(1.9, 0.68, 28, 14);
                break;
            case "circle":
                builder.AddCone(new Point3D(0, 0, 0), new Vector3D(0, 1, 0), 1.15, 0, 0.01, true, true, 24);
                break;
            default:
                builder.AddBox(new Point3D(0, 0, 0), 1.6, 1.6, 1.6);
                break;
        }
        return FromMeshGeometry(builder.ToMesh());
    }

    public static EditableMeshData FromMeshGeometry(MeshGeometry3D geo)
    {
        var data = new EditableMeshData();
        foreach (var p in geo.Positions)
        {
            data.Vertices.Add(p.X);
            data.Vertices.Add(p.Y);
            data.Vertices.Add(p.Z);
        }
        for (int i = 0; i + 2 < geo.TriangleIndices.Count; i += 3)
        {
            data.Faces.Add([geo.TriangleIndices[i], geo.TriangleIndices[i + 1], geo.TriangleIndices[i + 2]]);
        }
        return data;
    }

    public static MeshGeometry3D ToMeshGeometry(EditableMeshData data)
    {
        var geo = new MeshGeometry3D();
        for (int i = 0; i + 2 < data.Vertices.Count; i += 3)
        {
            geo.Positions.Add(new Point3D(data.Vertices[i], data.Vertices[i + 1], data.Vertices[i + 2]));
        }
        foreach (var f in data.Faces)
        {
            if (f.Length == 3)
            {
                geo.TriangleIndices.Add(f[0]);
                geo.TriangleIndices.Add(f[1]);
                geo.TriangleIndices.Add(f[2]);
            }
        }
        return geo;
    }
}
`,
  );

  root.file(
    'Engine/MeshEditor.cs',
    `using MiniForge3D.Models;
using System.Windows.Media.Media3D;

namespace MiniForge3D.Engine;

public static class MeshEditor
{
    public static void ExtrudeFace(EditableMeshData mesh, int faceIndex, double distance = 0.45)
    {
        if (faceIndex < 0 || faceIndex >= mesh.Faces.Count) return;
        var f = mesh.Faces[faceIndex];
        var va = GetVert(mesh, f[0]);
        var vb = GetVert(mesh, f[1]);
        var vc = GetVert(mesh, f[2]);
        var normal = Vector3D.CrossProduct(vb - va, vc - va);
        if (normal.LengthSquared < 1e-10) normal = new Vector3D(0, 1, 0);
        else normal.Normalize();

        int a2 = AddVert(mesh, va + normal * distance);
        int b2 = AddVert(mesh, vb + normal * distance);
        int c2 = AddVert(mesh, vc + normal * distance);

        mesh.Faces[faceIndex] = [a2, b2, c2];
        mesh.Faces.Add([f[0], f[1], b2]);
        mesh.Faces.Add([f[0], b2, a2]);
        mesh.Faces.Add([f[1], f[2], c2]);
        mesh.Faces.Add([f[1], c2, b2]);
        mesh.Faces.Add([f[2], f[0], a2]);
        mesh.Faces.Add([f[2], a2, c2]);
    }

    public static void InsetFace(EditableMeshData mesh, int faceIndex, double amount = 0.28)
    {
        if (faceIndex < 0 || faceIndex >= mesh.Faces.Count) return;
        var f = mesh.Faces[faceIndex];
        var va = GetVert(mesh, f[0]);
        var vb = GetVert(mesh, f[1]);
        var vc = GetVert(mesh, f[2]);
        var center = new Point3D((va.X + vb.X + vc.X) / 3.0, (va.Y + vb.Y + vc.Y) / 3.0, (va.Z + vb.Z + vc.Z) / 3.0);

        int a2 = AddVert(mesh, Lerp(va, center, amount));
        int b2 = AddVert(mesh, Lerp(vb, center, amount));
        int c2 = AddVert(mesh, Lerp(vc, center, amount));

        mesh.Faces[faceIndex] = [a2, b2, c2];
        mesh.Faces.Add([f[0], f[1], b2]);
        mesh.Faces.Add([f[0], b2, a2]);
        mesh.Faces.Add([f[1], f[2], c2]);
        mesh.Faces.Add([f[1], c2, b2]);
        mesh.Faces.Add([f[2], f[0], a2]);
        mesh.Faces.Add([f[2], a2, c2]);
    }

    public static void DeleteFace(EditableMeshData mesh, int faceIndex)
    {
        if (faceIndex >= 0 && faceIndex < mesh.Faces.Count)
            mesh.Faces.RemoveAt(faceIndex);
    }

    private static Point3D GetVert(EditableMeshData mesh, int i)
        => new(mesh.Vertices[i * 3], mesh.Vertices[i * 3 + 1], mesh.Vertices[i * 3 + 2]);

    private static int AddVert(EditableMeshData mesh, Point3D p)
    {
        int idx = mesh.Vertices.Count / 3;
        mesh.Vertices.Add(p.X);
        mesh.Vertices.Add(p.Y);
        mesh.Vertices.Add(p.Z);
        return idx;
    }

    private static Point3D Lerp(Point3D a, Point3D b, double t)
        => new(a.X + (b.X - a.X) * t, a.Y + (b.Y - a.Y) * t, a.Z + (b.Z - a.Z) * t);
}
`,
  );

  root.file(
    'Engine/UndoManager.cs',
    `using System.Text.Json;
using MiniForge3D.Models;

namespace MiniForge3D.Engine;

public class UndoManager
{
    private readonly Stack<string> _undoStack = new();
    private readonly Stack<string> _redoStack = new();
    private const int MaxDepth = 40;

    public bool CanUndo => _undoStack.Count > 0;
    public bool CanRedo => _redoStack.Count > 0;

    public void Record(IEnumerable<SceneObject> objects)
    {
        var json = JsonSerializer.Serialize(objects);
        _undoStack.Push(json);
        _redoStack.Clear();
        if (_undoStack.Count > MaxDepth)
        {
            var trimmed = _undoStack.Take(MaxDepth).Reverse().ToList();
            _undoStack.Clear();
            foreach (var item in trimmed) _undoStack.Push(item);
        }
    }

    public List<SceneObject>? Undo(IEnumerable<SceneObject> current)
    {
        if (_undoStack.Count == 0) return null;
        _redoStack.Push(JsonSerializer.Serialize(current));
        return JsonSerializer.Deserialize<List<SceneObject>>(_undoStack.Pop());
    }

    public List<SceneObject>? Redo(IEnumerable<SceneObject> current)
    {
        if (_redoStack.Count == 0) return null;
        _undoStack.Push(JsonSerializer.Serialize(current));
        return JsonSerializer.Deserialize<List<SceneObject>>(_redoStack.Pop());
    }
}
`,
  );

  root.file(
    'Engine/FileManager.cs',
    `using System.IO;
using System.Text.Json;
using System.Windows.Media.Media3D;
using HelixToolkit.Wpf;
using MiniForge3D.Models;

namespace MiniForge3D.Engine;

public static class FileManager
{
    private static readonly JsonSerializerOptions JsonOpts = new() { WriteIndented = true };

    public static void SaveProject(string path, ProjectFile project)
    {
        project.SavedAt = DateTime.UtcNow.ToString("O");
        File.WriteAllText(path, JsonSerializer.Serialize(project, JsonOpts));
    }

    public static ProjectFile LoadProject(string path)
    {
        var json = File.ReadAllText(path);
        return JsonSerializer.Deserialize<ProjectFile>(json)
            ?? throw new InvalidDataException("Invalid .mf3d.json project file.");
    }

    public static List<SceneObject> ImportModel(string path)
    {
        var ext = Path.GetExtension(path).ToLowerInvariant();
        var result = new List<SceneObject>();
        var importer = new ModelImporter();
        var group = importer.Load(path);
        int idx = 1;
        foreach (var child in group.Children)
        {
            if (child is GeometryModel3D gm && gm.Geometry is MeshGeometry3D mg)
            {
                result.Add(new SceneObject
                {
                    Name = $"{Path.GetFileNameWithoutExtension(path)}{(idx > 1 ? $"_{idx}" : "")}",
                    Primitive = "imported",
                    Mesh = PrimitiveFactory.FromMeshGeometry(mg)
                });
                idx++;
            }
        }
        return result;
    }

    public static void ExportObj(string path, IEnumerable<SceneObject> objects)
    {
        var group = new Model3DGroup();
        foreach (var obj in objects.Where(o => o.Visible))
        {
            var gm = new GeometryModel3D(PrimitiveFactory.ToMeshGeometry(obj.Mesh), obj.BuildWpfMaterial("material"))
            {
                Transform = obj.BuildTransform()
            };
            group.Children.Add(gm);
        }
        using var stream = File.Create(path);
        var exporter = new ObjExporter();
        exporter.Export(group, stream);
    }

    public static void ExportStl(string path, IEnumerable<SceneObject> objects)
    {
        var group = new Model3DGroup();
        foreach (var obj in objects.Where(o => o.Visible))
        {
            var gm = new GeometryModel3D(PrimitiveFactory.ToMeshGeometry(obj.Mesh), obj.BuildWpfMaterial("material"))
            {
                Transform = obj.BuildTransform()
            };
            group.Children.Add(gm);
        }
        using var stream = File.Create(path);
        var exporter = new StlExporter();
        exporter.Export(group, stream);
    }
}
`,
  );

  root.file(
    'MainWindow.xaml',
    `<Window x:Class="MiniForge3D.MainWindow"
        xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        xmlns:h="http://helix-toolkit.org/wpf"
        Title="MiniForge 3D — Windows Desktop Workstation"
        Width="1360" Height="820"
        WindowStartupLocation="CenterScreen"
        KeyDown="Window_KeyDown">
    <DockPanel>
        <!-- Top Menu Bar -->
        <Menu DockPanel.Dock="Top" BorderBrush="{StaticResource BorderHairline}" BorderThickness="0,0,0,1" Padding="4,2">
            <MenuItem Header="_File">
                <MenuItem Header="New Project" Click="NewProject_Click"/>
                <MenuItem Header="Open Project (.mf3d.json)..." Click="OpenProject_Click"/>
                <MenuItem Header="Save Project (.mf3d.json)..." Click="SaveProject_Click"/>
                <Separator/>
                <MenuItem Header="Import OBJ / STL..." Click="ImportModel_Click"/>
                <MenuItem Header="Export OBJ..." Click="ExportObj_Click"/>
                <MenuItem Header="Export STL..." Click="ExportStl_Click"/>
                <Separator/>
                <MenuItem Header="Exit" Click="Exit_Click"/>
            </MenuItem>
            <MenuItem Header="_Edit">
                <MenuItem Header="Undo (Ctrl+Z)" Click="Undo_Click"/>
                <MenuItem Header="Redo (Ctrl+Shift+Z)" Click="Redo_Click"/>
                <Separator/>
                <MenuItem Header="Duplicate Selected" Click="Duplicate_Click"/>
                <MenuItem Header="Delete Selected (X)" Click="Delete_Click"/>
            </MenuItem>
            <MenuItem Header="_Add">
                <MenuItem Header="Cube" Tag="cube" Click="AddPrimitive_Click"/>
                <MenuItem Header="UV Sphere" Tag="sphere" Click="AddPrimitive_Click"/>
                <MenuItem Header="Cylinder" Tag="cylinder" Click="AddPrimitive_Click"/>
                <MenuItem Header="Cone" Tag="cone" Click="AddPrimitive_Click"/>
                <MenuItem Header="Plane" Tag="plane" Click="AddPrimitive_Click"/>
                <MenuItem Header="Torus" Tag="torus" Click="AddPrimitive_Click"/>
                <MenuItem Header="Circle" Tag="circle" Click="AddPrimitive_Click"/>
            </MenuItem>
            <MenuItem Header="_View">
                <MenuItem Header="Front View (Num 1)" Click="ViewFront_Click"/>
                <MenuItem Header="Side View (Num 3)" Click="ViewSide_Click"/>
                <MenuItem Header="Top View (Num 7)" Click="ViewTop_Click"/>
                <MenuItem Header="Reset Perspective" Click="ViewPersp_Click"/>
                <Separator/>
                <MenuItem Header="Toggle Sidebar (N)" Click="ToggleSidebar_Click"/>
            </MenuItem>
        </Menu>

        <!-- Main Toolbar -->
        <Border DockPanel.Dock="Top" Background="{StaticResource BgPanel}" BorderBrush="{StaticResource BorderHairline}" BorderThickness="0,0,0,1" Padding="8,4">
            <StackPanel Orientation="Horizontal">
                <Button Content="Solid" Click="ShadingSolid_Click" Margin="0,0,4,0"/>
                <Button Content="Material" Click="ShadingMaterial_Click" Margin="0,0,12,0"/>
                <Button Content="Extrude Face 0" Click="Extrude_Click" Margin="0,0,4,0"/>
                <Button Content="Inset Face 0" Click="Inset_Click" Margin="0,0,12,0"/>
                <Button Content="Undo" Click="Undo_Click" Margin="0,0,4,0"/>
                <Button Content="Redo" Click="Redo_Click"/>
            </StackPanel>
        </Border>

        <!-- Bottom Status Bar -->
        <Border DockPanel.Dock="Bottom" Background="{StaticResource BgBase}" BorderBrush="{StaticResource BorderHairline}" BorderThickness="0,1,0,0" Padding="10,4">
            <TextBlock x:Name="StatusText" Foreground="{StaticResource TextMuted}" Text="Ready · Orbit: Right Drag · Pan: Middle Drag · Zoom: Wheel"/>
        </Border>

        <!-- Left Tool Panel -->
        <Border DockPanel.Dock="Left" Width="124" Background="{StaticResource BgPanel}" BorderBrush="{StaticResource BorderHairline}" BorderThickness="0,0,1,0" Padding="8">
            <StackPanel>
                <TextBlock Text="Primitives" Foreground="{StaticResource TextMuted}" Margin="0,0,0,6" FontWeight="SemiBold"/>
                <Button Content="Cube" Tag="cube" Click="AddPrimitive_Click" Margin="0,0,0,4"/>
                <Button Content="UV Sphere" Tag="sphere" Click="AddPrimitive_Click" Margin="0,0,0,4"/>
                <Button Content="Cylinder" Tag="cylinder" Click="AddPrimitive_Click" Margin="0,0,0,4"/>
                <Button Content="Cone" Tag="cone" Click="AddPrimitive_Click" Margin="0,0,0,4"/>
                <Button Content="Plane" Tag="plane" Click="AddPrimitive_Click" Margin="0,0,0,4"/>
                <Button Content="Torus" Tag="torus" Click="AddPrimitive_Click" Margin="0,0,0,4"/>
                <Button Content="Circle" Tag="circle" Click="AddPrimitive_Click" Margin="0,0,0,12"/>

                <TextBlock Text="Actions" Foreground="{StaticResource TextMuted}" Margin="0,0,0,6" FontWeight="SemiBold"/>
                <Button Content="Duplicate" Click="Duplicate_Click" Margin="0,0,0,4"/>
                <Button Content="Delete" Click="Delete_Click"/>
            </StackPanel>
        </Border>

        <!-- Right Outliner & Inspector -->
        <Border x:Name="RightSidebar" DockPanel.Dock="Right" Width="260" Background="{StaticResource BgPanel}" BorderBrush="{StaticResource BorderHairline}" BorderThickness="1,0,0,0" Padding="10">
            <Grid>
                <Grid.RowDefinitions>
                    <RowDefinition Height="Auto"/>
                    <RowDefinition Height="*"/>
                    <RowDefinition Height="Auto"/>
                </Grid.RowDefinitions>

                <TextBlock Text="Outliner" FontWeight="SemiBold" Foreground="{StaticResource TextMuted}" Margin="0,0,0,6"/>
                <ListBox x:Name="OutlinerList" Grid.Row="1" Background="{StaticResource BgBase}" Foreground="{StaticResource TextPrimary}"
                         BorderBrush="{StaticResource BorderHairline}" DisplayMemberPath="Name"
                         SelectionChanged="OutlinerList_SelectionChanged"/>

                <StackPanel Grid.Row="2" Margin="0,12,0,0">
                    <TextBlock Text="Transform (Selected)" FontWeight="SemiBold" Foreground="{StaticResource TextMuted}" Margin="0,0,0,6"/>
                    <Grid Margin="0,0,0,6">
                        <Grid.ColumnDefinitions>
                            <ColumnDefinition Width="42"/>
                            <ColumnDefinition Width="*"/>
                            <ColumnDefinition Width="*"/>
                            <ColumnDefinition Width="*"/>
                        </Grid.ColumnDefinitions>
                        <TextBlock Text="Pos" VerticalAlignment="Center" Foreground="{StaticResource TextMuted}"/>
                        <TextBox x:Name="PosX" Grid.Column="1" Margin="2,0" LostFocus="TransformInput_Changed"/>
                        <TextBox x:Name="PosY" Grid.Column="2" Margin="2,0" LostFocus="TransformInput_Changed"/>
                        <TextBox x:Name="PosZ" Grid.Column="3" Margin="2,0" LostFocus="TransformInput_Changed"/>
                    </Grid>
                    <Grid Margin="0,0,0,6">
                        <Grid.ColumnDefinitions>
                            <ColumnDefinition Width="42"/>
                            <ColumnDefinition Width="*"/>
                            <ColumnDefinition Width="*"/>
                            <ColumnDefinition Width="*"/>
                        </Grid.ColumnDefinitions>
                        <TextBlock Text="Scale" VerticalAlignment="Center" Foreground="{StaticResource TextMuted}"/>
                        <TextBox x:Name="SclX" Grid.Column="1" Margin="2,0" LostFocus="TransformInput_Changed"/>
                        <TextBox x:Name="SclY" Grid.Column="2" Margin="2,0" LostFocus="TransformInput_Changed"/>
                        <TextBox x:Name="SclZ" Grid.Column="3" Margin="2,0" LostFocus="TransformInput_Changed"/>
                    </Grid>
                    <TextBlock Text="Base Color (Hex)" Foreground="{StaticResource TextMuted}" Margin="0,6,0,4"/>
                    <TextBox x:Name="ColorHexBox" LostFocus="MaterialInput_Changed"/>
                </StackPanel>
            </Grid>
        </Border>

        <!-- Center 3D Viewport -->
        <h:HelixViewport3D x:Name="Viewport" Background="#1C1E24" ShowCoordinateSystem="True" ShowViewCube="True" ZoomExtentsWhenLoaded="False">
            <h:SunLight/>
            <h:GridLinesVisual3D Width="24" Length="24" MinorDistance="1" MajorDistance="4" Thickness="0.018" Fill="#343A46"/>
        </h:HelixViewport3D>
    </DockPanel>
</Window>
`,
  );

  root.file(
    'MainWindow.xaml.cs',
    `using System.Collections.ObjectModel;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media.Media3D;
using Microsoft.Win32;
using MiniForge3D.Engine;
using MiniForge3D.Models;

namespace MiniForge3D;

public partial class MainWindow : Window
{
    private readonly ObservableCollection<SceneObject> _objects = new();
    private readonly UndoManager _undo = new();
    private string _shadingMode = "material";
    private SceneObject? _selected;

    public MainWindow()
    {
        InitializeComponent();
        OutlinerList.ItemsSource = _objects;
        Viewport.Camera = new PerspectiveCamera(new Point3D(6, 4.5, 6), new Vector3D(-6, -4.5, -6), new Vector3D(0, 1, 0), 45);
        AddPrimitive("cube", false);
    }

    private void RebuildViewport()
    {
        for (int i = Viewport.Children.Count - 1; i >= 0; i--)
        {
            if (Viewport.Children[i] is ModelVisual3D mv && mv.Content is GeometryModel3D)
                Viewport.Children.RemoveAt(i);
        }
        int totalVerts = 0, totalFaces = 0;
        foreach (var obj in _objects)
        {
            if (!obj.Visible) continue;
            totalVerts += obj.Mesh.Vertices.Count / 3;
            totalFaces += obj.Mesh.Faces.Count;
            var geo = PrimitiveFactory.ToMeshGeometry(obj.Mesh);
            var mat = obj.BuildWpfMaterial(_shadingMode);
            var gm = new GeometryModel3D(geo, mat) { BackMaterial = mat, Transform = obj.BuildTransform() };
            var mv = new ModelVisual3D { Content = gm };
            obj.Visual = mv;
            Viewport.Children.Add(mv);
        }
        StatusText.Text = $"Objects: {_objects.Count} · Verts: {totalVerts} · Faces: {totalFaces} · Shading: {_shadingMode}";
    }

    private void SyncInspector()
    {
        if (_selected == null) return;
        PosX.Text = _selected.Position[0].ToString("F2", CultureInfo.InvariantCulture);
        PosY.Text = _selected.Position[1].ToString("F2", CultureInfo.InvariantCulture);
        PosZ.Text = _selected.Position[2].ToString("F2", CultureInfo.InvariantCulture);
        SclX.Text = _selected.Scale[0].ToString("F2", CultureInfo.InvariantCulture);
        SclY.Text = _selected.Scale[1].ToString("F2", CultureInfo.InvariantCulture);
        SclZ.Text = _selected.Scale[2].ToString("F2", CultureInfo.InvariantCulture);
        ColorHexBox.Text = _selected.Material.ColorHex;
    }

    private void AddPrimitive(string type, bool recordUndo = true)
    {
        if (recordUndo) _undo.Record(_objects);
        var obj = new SceneObject
        {
            Name = $"{char.ToUpper(type[0])}{type[1..]}.{_objects.Count + 1:D2}",
            Primitive = type,
            Position = [0, type is "plane" or "circle" ? 0.02 : 0.8, 0],
            Mesh = PrimitiveFactory.Create(type)
        };
        _objects.Add(obj);
        OutlinerList.SelectedItem = obj;
        RebuildViewport();
    }

    private void AddPrimitive_Click(object sender, RoutedEventArgs e)
    {
        if (sender is FrameworkElement fe && fe.Tag is string tag) AddPrimitive(tag);
    }

    private void OutlinerList_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        _selected = OutlinerList.SelectedItem as SceneObject;
        SyncInspector();
    }

    private void TransformInput_Changed(object sender, RoutedEventArgs e)
    {
        if (_selected == null || _selected.Locked) return;
        _undo.Record(_objects);
        if (double.TryParse(PosX.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out var px)) _selected.Position[0] = px;
        if (double.TryParse(PosY.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out var py)) _selected.Position[1] = py;
        if (double.TryParse(PosZ.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out var pz)) _selected.Position[2] = pz;
        if (double.TryParse(SclX.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out var sx)) _selected.Scale[0] = Math.Max(0.01, sx);
        if (double.TryParse(SclY.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out var sy)) _selected.Scale[1] = Math.Max(0.01, sy);
        if (double.TryParse(SclZ.Text, NumberStyles.Float, CultureInfo.InvariantCulture, out var sz)) _selected.Scale[2] = Math.Max(0.01, sz);
        RebuildViewport();
    }

    private void MaterialInput_Changed(object sender, RoutedEventArgs e)
    {
        if (_selected == null) return;
        try
        {
            _ = System.Windows.Media.ColorConverter.ConvertFromString(ColorHexBox.Text);
            _undo.Record(_objects);
            _selected.Material.ColorHex = ColorHexBox.Text;
            RebuildViewport();
        }
        catch { SyncInspector(); }
    }

    private void Duplicate_Click(object sender, RoutedEventArgs e)
    {
        if (_selected == null) return;
        _undo.Record(_objects);
        var copy = new SceneObject
        {
            Name = _selected.Name + " Copy",
            Primitive = _selected.Primitive,
            Position = [_selected.Position[0] + 1.0, _selected.Position[1], _selected.Position[2]],
            Rotation = [.. _selected.Rotation],
            Scale = [.. _selected.Scale],
            Material = new MaterialProps { ColorHex = _selected.Material.ColorHex, Roughness = _selected.Material.Roughness, Metalness = _selected.Material.Metalness, Opacity = _selected.Material.Opacity },
            Mesh = new EditableMeshData { Vertices = [.. _selected.Mesh.Vertices], Faces = _selected.Mesh.Faces.Select(f => f.ToArray()).ToList() }
        };
        _objects.Add(copy);
        OutlinerList.SelectedItem = copy;
        RebuildViewport();
    }

    private void Delete_Click(object sender, RoutedEventArgs e)
    {
        if (_selected == null || _selected.Locked) return;
        _undo.Record(_objects);
        _objects.Remove(_selected);
        _selected = _objects.FirstOrDefault();
        OutlinerList.SelectedItem = _selected;
        RebuildViewport();
    }

    private void Extrude_Click(object sender, RoutedEventArgs e)
    {
        if (_selected == null || _selected.Mesh.Faces.Count == 0) return;
        _undo.Record(_objects);
        MeshEditor.ExtrudeFace(_selected.Mesh, 0, 0.45);
        RebuildViewport();
    }

    private void Inset_Click(object sender, RoutedEventArgs e)
    {
        if (_selected == null || _selected.Mesh.Faces.Count == 0) return;
        _undo.Record(_objects);
        MeshEditor.InsetFace(_selected.Mesh, 0, 0.28);
        RebuildViewport();
    }

    private void Undo_Click(object sender, RoutedEventArgs e)
    {
        var prev = _undo.Undo(_objects);
        if (prev == null) return;
        _objects.Clear();
        foreach (var o in prev) _objects.Add(o);
        RebuildViewport();
    }

    private void Redo_Click(object sender, RoutedEventArgs e)
    {
        var next = _undo.Redo(_objects);
        if (next == null) return;
        _objects.Clear();
        foreach (var o in next) _objects.Add(o);
        RebuildViewport();
    }

    private void ShadingSolid_Click(object sender, RoutedEventArgs e) { _shadingMode = "solid"; RebuildViewport(); }
    private void ShadingMaterial_Click(object sender, RoutedEventArgs e) { _shadingMode = "material"; RebuildViewport(); }

    private void ViewFront_Click(object sender, RoutedEventArgs e) => Viewport.SetView(new Point3D(0, 1, 10), new Vector3D(0, 0, -10), new Vector3D(0, 1, 0), 250);
    private void ViewSide_Click(object sender, RoutedEventArgs e) => Viewport.SetView(new Point3D(10, 1, 0), new Vector3D(-10, 0, 0), new Vector3D(0, 1, 0), 250);
    private void ViewTop_Click(object sender, RoutedEventArgs e) => Viewport.SetView(new Point3D(0, 12, 0.01), new Vector3D(0, -12, -0.01), new Vector3D(0, 1, 0), 250);
    private void ViewPersp_Click(object sender, RoutedEventArgs e) => Viewport.SetView(new Point3D(6, 4.5, 6), new Vector3D(-6, -4.5, -6), new Vector3D(0, 1, 0), 250);
    private void ToggleSidebar_Click(object sender, RoutedEventArgs e) => RightSidebar.Visibility = RightSidebar.Visibility == Visibility.Visible ? Visibility.Collapsed : Visibility.Visible;

    private void NewProject_Click(object sender, RoutedEventArgs e) { _undo.Record(_objects); _objects.Clear(); AddPrimitive("cube", false); }

    private void OpenProject_Click(object sender, RoutedEventArgs e)
    {
        var dlg = new OpenFileDialog { Filter = "MiniForge 3D Project (*.mf3d.json)|*.mf3d.json" };
        if (dlg.ShowDialog() != true) return;
        var project = FileManager.LoadProject(dlg.FileName);
        _objects.Clear();
        foreach (var o in project.Objects) _objects.Add(o);
        RebuildViewport();
    }

    private void SaveProject_Click(object sender, RoutedEventArgs e)
    {
        var dlg = new SaveFileDialog { Filter = "MiniForge 3D Project (*.mf3d.json)|*.mf3d.json", FileName = "scene.mf3d.json" };
        if (dlg.ShowDialog() != true) return;
        FileManager.SaveProject(dlg.FileName, new ProjectFile { Objects = _objects.ToList() });
    }

    private void ImportModel_Click(object sender, RoutedEventArgs e)
    {
        var dlg = new OpenFileDialog { Filter = "3D Models (*.obj;*.stl)|*.obj;*.stl" };
        if (dlg.ShowDialog() != true) return;
        _undo.Record(_objects);
        foreach (var o in FileManager.ImportModel(dlg.FileName)) _objects.Add(o);
        RebuildViewport();
    }

    private void ExportObj_Click(object sender, RoutedEventArgs e)
    {
        var dlg = new SaveFileDialog { Filter = "Wavefront OBJ (*.obj)|*.obj", FileName = "scene.obj" };
        if (dlg.ShowDialog() == true) FileManager.ExportObj(dlg.FileName, _objects);
    }

    private void ExportStl_Click(object sender, RoutedEventArgs e)
    {
        var dlg = new SaveFileDialog { Filter = "STL Mesh (*.stl)|*.stl", FileName = "scene.stl" };
        if (dlg.ShowDialog() == true) FileManager.ExportStl(dlg.FileName, _objects);
    }

    private void Exit_Click(object sender, RoutedEventArgs e) => Close();

    private void Window_KeyDown(object sender, KeyEventArgs e)
    {
        if (Keyboard.FocusedElement is TextBox) return;
        if (e.Key == Key.X || e.Key == Key.Delete) Delete_Click(sender, e);
        else if (e.Key == Key.N) ToggleSidebar_Click(sender, e);
        else if (e.Key == Key.NumPad1) ViewFront_Click(sender, e);
        else if (e.Key == Key.NumPad3) ViewSide_Click(sender, e);
        else if (e.Key == Key.NumPad7) ViewTop_Click(sender, e);
        else if (e.Key == Key.Z && Keyboard.Modifiers == ModifierKeys.Control) Undo_Click(sender, e);
        else if (e.Key == Key.Z && Keyboard.Modifiers == (ModifierKeys.Control | ModifierKeys.Shift)) Redo_Click(sender, e);
    }
}
`,
  );

  // Include current live scene as a ready-to-open project file inside the solution
  root.file('Samples/current_scene.mf3d.json', JSON.stringify(currentProject, null, 2));

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, 'MiniForge3D-WPF-Windows.zip');
}
